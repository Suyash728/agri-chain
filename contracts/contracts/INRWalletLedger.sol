// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./AccessControlRoles.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title INRWalletLedger
 * @notice On-chain INR balance ledger (denominated in integer paise: 1 INR = 100 paise)
 *         for the 5 single-entity AgriChain framework roles. Enables atomic buyer-debit
 *         and seller-credit settlements during custody transfers.
 */
contract INRWalletLedger is AccessControlRoles, Pausable, ReentrancyGuard {
    enum RoleId { ADMIN, FARMER, LOGISTICS, DARK_STORE, CONSUMER }

    mapping(address => uint256) private _balances;
    mapping(RoleId => address) public roleAccounts;

    event RoleAccountSet(RoleId indexed roleId, address indexed account);
    event WalletFunded(address indexed account, uint256 amountPaise, uint256 newBalancePaise, uint256 timestamp);
    event WalletReset(address indexed account, uint256 newBalancePaise, uint256 timestamp);
    event TransactionSettled(
        bytes32 indexed batchId,
        address indexed buyer,
        address indexed seller,
        uint256 amountPaise,
        uint256 buyerBalanceAfterPaise,
        uint256 sellerBalanceAfterPaise,
        string stageLabel,
        uint256 timestamp
    );

    function setRoleAccount(RoleId roleId, address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(account != address(0), "INRWalletLedger: zero address");
        roleAccounts[roleId] = account;
        emit RoleAccountSet(roleId, account);
    }

    function setAllRoleAccounts(
        address adminAccount,
        address farmerAccount,
        address logisticsAccount,
        address darkStoreAccount,
        address consumerAccount
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(
            adminAccount != address(0) &&
            farmerAccount != address(0) &&
            logisticsAccount != address(0) &&
            darkStoreAccount != address(0) &&
            consumerAccount != address(0),
            "INRWalletLedger: zero address"
        );
        roleAccounts[RoleId.ADMIN] = adminAccount;
        roleAccounts[RoleId.FARMER] = farmerAccount;
        roleAccounts[RoleId.LOGISTICS] = logisticsAccount;
        roleAccounts[RoleId.DARK_STORE] = darkStoreAccount;
        roleAccounts[RoleId.CONSUMER] = consumerAccount;

        emit RoleAccountSet(RoleId.ADMIN, adminAccount);
        emit RoleAccountSet(RoleId.FARMER, farmerAccount);
        emit RoleAccountSet(RoleId.LOGISTICS, logisticsAccount);
        emit RoleAccountSet(RoleId.DARK_STORE, darkStoreAccount);
        emit RoleAccountSet(RoleId.CONSUMER, consumerAccount);
    }

    function fundWallet(address account, uint256 amountPaise) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(account != address(0), "INRWalletLedger: zero address");
        require(amountPaise > 0, "INRWalletLedger: amount must be positive");
        _balances[account] += amountPaise;
        emit WalletFunded(account, amountPaise, _balances[account], block.timestamp);
    }

    function setWalletBalance(address account, uint256 newBalancePaise) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(account != address(0), "INRWalletLedger: zero address");
        _balances[account] = newBalancePaise;
        emit WalletReset(account, newBalancePaise, block.timestamp);
    }

    function settleTransfer(
        bytes32 batchId,
        address buyer,
        address seller,
        uint256 amountPaise,
        string calldata stageLabel
    ) external nonReentrant whenNotPaused {
        require(
            hasRole(SETTLER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "INRWalletLedger: caller is not authorized settler"
        );
        require(buyer != address(0) && seller != address(0), "INRWalletLedger: zero party address");
        require(buyer != seller, "INRWalletLedger: buyer and seller must differ");
        require(_balances[buyer] >= amountPaise, "INRWalletLedger: insufficient buyer balance");

        _balances[buyer] -= amountPaise;
        _balances[seller] += amountPaise;

        emit TransactionSettled(
            batchId,
            buyer,
            seller,
            amountPaise,
            _balances[buyer],
            _balances[seller],
            stageLabel,
            block.timestamp
        );
    }

    function balanceOf(address account) external view returns (uint256) {
        return _balances[account];
    }

    function getRoleBalance(RoleId roleId) external view returns (uint256) {
        return _balances[roleAccounts[roleId]];
    }

    function getAllRoleBalances() external view returns (
        uint256 farmerPaise,
        uint256 logisticsPaise,
        uint256 darkStorePaise,
        uint256 consumerPaise
    ) {
        return (
            _balances[roleAccounts[RoleId.FARMER]],
            _balances[roleAccounts[RoleId.LOGISTICS]],
            _balances[roleAccounts[RoleId.DARK_STORE]],
            _balances[roleAccounts[RoleId.CONSUMER]]
        );
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }
}
