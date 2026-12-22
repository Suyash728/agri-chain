// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./AccessControlRoles.sol";
import "./INRWalletLedger.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title CustodyTransfer
 * @notice Forward-only custody state machine with atomic INRWalletLedger settlement
 *         and immutable on-chain spoilage/price degradation tracking.
 */
contract CustodyTransfer is AccessControlRoles, Pausable, ReentrancyGuard {
    enum CustodyState { REGISTERED, IN_TRANSIT, IN_STORAGE, AT_RETAIL, SOLD }

    struct CustodyRecord {
        address currentHolder;
        CustodyState state;
        uint256 farmerBasePricePaise;
        uint256 activePricePaise;
        uint256 lastSettledPaise;
        uint256 totalSpoilageDeductionPaise;
        bool isSpoiled;
        bool exists;
    }

    struct StageRecord {
        CustodyState state;
        address fromHolder;
        address toHolder;
        uint256 settledPaise;
        uint256 askingPricePaise;
        uint256 timestamp;
    }

    struct SpoilageRecord {
        string reporterRole;
        address reporter;
        CustodyState stage;
        uint16 deductionBps;
        uint256 priceBeforePaise;
        uint256 priceAfterPaise;
        uint256 deductionPaise;
        string remark;
        uint256 timestamp;
    }

    INRWalletLedger public walletLedger;
    mapping(bytes32 => CustodyRecord) public custody;
    mapping(bytes32 => StageRecord[]) internal _stageHistory;
    mapping(bytes32 => SpoilageRecord[]) internal _spoilageLogs;

    event WalletLedgerUpdated(address indexed ledgerAddress);
    event CustodyInitialized(bytes32 indexed batchId, address indexed farmer, uint256 askingPricePaise, uint256 timestamp);
    event CustodyTransferred(
        bytes32 indexed batchId,
        address indexed from,
        address indexed to,
        CustodyState newState,
        uint256 settledPaise,
        uint256 nextAskingPricePaise,
        uint256 timestamp
    );
    event SpoilageReported(
        bytes32 indexed batchId,
        string reporterRole,
        address indexed reporter,
        CustodyState stage,
        uint16 deductionBps,
        uint256 priceBeforePaise,
        uint256 priceAfterPaise,
        uint256 deductionPaise,
        string remark,
        uint256 timestamp
    );
    event PriceDegraded(
        bytes32 indexed batchId,
        uint256 priceBeforePaise,
        uint256 priceAfterPaise,
        uint256 deductionPaise,
        uint256 timestamp
    );

    constructor(address walletLedgerAddress) {
        if (walletLedgerAddress != address(0)) {
            walletLedger = INRWalletLedger(walletLedgerAddress);
        }
    }

    function setWalletLedger(address walletLedgerAddress) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(walletLedgerAddress != address(0), "CustodyTransfer: zero ledger address");
        walletLedger = INRWalletLedger(walletLedgerAddress);
        emit WalletLedgerUpdated(walletLedgerAddress);
    }

    function initializeCustody(bytes32 batchId, address initialHolder) external whenNotPaused {
        _initCustody(batchId, initialHolder, 0);
    }

    function initializeCustodyWithPrice(
        bytes32 batchId,
        address initialHolder,
        uint256 farmerAskingPricePaise
    ) external whenNotPaused {
        _initCustody(batchId, initialHolder, farmerAskingPricePaise);
    }

    function _initCustody(bytes32 batchId, address initialHolder, uint256 farmerAskingPricePaise) internal {
        require(
            hasRole(FARMER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "CustodyTransfer: caller is not authorized as farmer or admin"
        );
        require(initialHolder != address(0), "CustodyTransfer: zero initial holder");
        require(!custody[batchId].exists, "CustodyTransfer: batch custody already initialized");

        custody[batchId] = CustodyRecord({
            currentHolder: initialHolder,
            state: CustodyState.REGISTERED,
            farmerBasePricePaise: farmerAskingPricePaise,
            activePricePaise: farmerAskingPricePaise,
            lastSettledPaise: 0,
            totalSpoilageDeductionPaise: 0,
            isSpoiled: false,
            exists: true
        });

        _stageHistory[batchId].push(StageRecord({
            state: CustodyState.REGISTERED,
            fromHolder: address(0),
            toHolder: initialHolder,
            settledPaise: 0,
            askingPricePaise: farmerAskingPricePaise,
            timestamp: block.timestamp
        }));

        emit CustodyInitialized(batchId, initialHolder, farmerAskingPricePaise, block.timestamp);
    }

    /**
     * @notice Advance custody forward, atomically settling activePricePaise from buyer `to`
     *         to seller `from` via INRWalletLedger when ownership changes and walletLedger is configured.
     * @param nextAskingPricePaise New downstream asking price in paise (if 0, preserves current activePricePaise).
     */
    function transferCustody(
        bytes32 batchId,
        address to,
        CustodyState newState,
        uint256 nextAskingPricePaise
    ) external nonReentrant whenNotPaused {
        CustodyRecord storage c = custody[batchId];
        require(c.exists, "CustodyTransfer: unknown batch");
        require(to != address(0), "CustodyTransfer: zero recipient");
        require(uint8(newState) > uint8(c.state), "CustodyTransfer: no backward or identical transitions");

        if (newState == CustodyState.IN_TRANSIT) {
            require(
                hasRole(LOGISTICS_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
                "CustodyTransfer: requires LOGISTICS_ROLE"
            );
        } else if (newState == CustodyState.IN_STORAGE || newState == CustodyState.AT_RETAIL) {
            require(
                hasRole(RETAILER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
                "CustodyTransfer: requires RETAILER_ROLE"
            );
        } else if (newState == CustodyState.SOLD) {
            require(
                hasRole(CONSUMER_ROLE, msg.sender) ||
                hasRole(RETAILER_ROLE, msg.sender) ||
                hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
                "CustodyTransfer: requires CONSUMER_ROLE or RETAILER_ROLE"
            );
        }

        address from = c.currentHolder;
        uint256 settledPaise = 0;

        // Settle active price when custody changes hands (skip for self-transitions like IN_STORAGE -> AT_RETAIL)
        if (from != to && c.activePricePaise > 0 && address(walletLedger) != address(0)) {
            settledPaise = c.activePricePaise;
            walletLedger.settleTransfer(batchId, to, from, settledPaise, _stateLabel(newState));
            c.lastSettledPaise = settledPaise;
        } else if (from != to && c.activePricePaise > 0) {
            settledPaise = c.activePricePaise;
            c.lastSettledPaise = settledPaise;
        }

        c.currentHolder = to;
        c.state = newState;

        if (newState == CustodyState.SOLD) {
            if (settledPaise > 0) {
                c.activePricePaise = settledPaise;
            }
        } else if (nextAskingPricePaise > 0) {
            c.activePricePaise = nextAskingPricePaise;
        }

        _stageHistory[batchId].push(StageRecord({
            state: newState,
            fromHolder: from,
            toHolder: to,
            settledPaise: settledPaise,
            askingPricePaise: c.activePricePaise,
            timestamp: block.timestamp
        }));

        emit CustodyTransferred(
            batchId,
            from,
            to,
            newState,
            settledPaise,
            c.activePricePaise,
            block.timestamp
        );
    }

    /**
     * @notice Record an immutable spoilage/damage remark and automatically degrade the batch's
     *         active valuation / selling price on-chain by `deductionBps` (1..10000).
     */
    function reportSpoilage(
        bytes32 batchId,
        uint16 deductionBps,
        string calldata remark
    ) external nonReentrant whenNotPaused {
        CustodyRecord storage c = custody[batchId];
        require(c.exists, "CustodyTransfer: unknown batch");
        require(c.state != CustodyState.REGISTERED, "CustodyTransfer: batch not yet dispatched");
        require(deductionBps > 0 && deductionBps <= 10000, "CustodyTransfer: invalid deduction bps");
        require(bytes(remark).length > 0, "CustodyTransfer: remark required");
        require(
            hasRole(LOGISTICS_ROLE, msg.sender) ||
            hasRole(RETAILER_ROLE, msg.sender) ||
            hasRole(CONSUMER_ROLE, msg.sender) ||
            hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "CustodyTransfer: caller cannot report spoilage"
        );

        uint256 priceBefore = c.activePricePaise;
        uint256 deduction = (priceBefore * uint256(deductionBps)) / 10000;
        uint256 priceAfter = priceBefore - deduction;

        c.activePricePaise = priceAfter;
        c.totalSpoilageDeductionPaise += deduction;
        c.isSpoiled = true;

        string memory roleLabel = _resolveReporterRole(msg.sender);

        _spoilageLogs[batchId].push(SpoilageRecord({
            reporterRole: roleLabel,
            reporter: msg.sender,
            stage: c.state,
            deductionBps: deductionBps,
            priceBeforePaise: priceBefore,
            priceAfterPaise: priceAfter,
            deductionPaise: deduction,
            remark: remark,
            timestamp: block.timestamp
        }));

        emit SpoilageReported(
            batchId,
            roleLabel,
            msg.sender,
            c.state,
            deductionBps,
            priceBefore,
            priceAfter,
            deduction,
            remark,
            block.timestamp
        );
        emit PriceDegraded(batchId, priceBefore, priceAfter, deduction, block.timestamp);
    }

    function _resolveReporterRole(address caller) internal view returns (string memory) {
        if (hasRole(LOGISTICS_ROLE, caller)) return "Logistics Manager";
        if (hasRole(RETAILER_ROLE, caller)) return "Dark Store Manager";
        if (hasRole(CONSUMER_ROLE, caller)) return "Consumer";
        return "Admin";
    }

    function _stateLabel(CustodyState st) internal pure returns (string memory) {
        if (st == CustodyState.REGISTERED) return "CREATED";
        if (st == CustodyState.IN_TRANSIT) return "IN_TRANSIT";
        if (st == CustodyState.IN_STORAGE) return "IN_STORAGE";
        if (st == CustodyState.AT_RETAIL) return "AT_RETAIL";
        return "SOLD";
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function getCustody(bytes32 batchId) external view returns (
        address currentHolder,
        CustodyState state,
        uint256 cumulativePricePaise,
        bool exists
    ) {
        CustodyRecord storage c = custody[batchId];
        return (c.currentHolder, c.state, c.activePricePaise, c.exists);
    }

    function getCustodyDetails(bytes32 batchId) external view returns (
        address currentHolder,
        CustodyState state,
        uint256 farmerBasePricePaise,
        uint256 activePricePaise,
        uint256 lastSettledPaise,
        uint256 totalSpoilageDeductionPaise,
        bool isSpoiled,
        bool exists
    ) {
        CustodyRecord storage c = custody[batchId];
        return (
            c.currentHolder,
            c.state,
            c.farmerBasePricePaise,
            c.activePricePaise,
            c.lastSettledPaise,
            c.totalSpoilageDeductionPaise,
            c.isSpoiled,
            c.exists
        );
    }

    function getCustodyHistory(bytes32 batchId) external view returns (StageRecord[] memory) {
        return _stageHistory[batchId];
    }

    function getSpoilageRecords(bytes32 batchId) external view returns (SpoilageRecord[] memory) {
        return _spoilageLogs[batchId];
    }
}
