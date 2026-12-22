// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./AccessControlRoles.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/math/SafeCast.sol";

contract ColdChainMonitor is AccessControlRoles, Pausable {
    using SafeCast for int256;
    using SafeCast for uint256;

    struct ConditionRecord {
        int64 tempDeciC;
        uint32 humidityPct;
        bool breach;
        uint48 timestamp;
    }

    struct HardwareAnchor {
        string deviceId;
        bytes32 recordHash;
        int64 tempDeciC;
        uint32 humidityPct;
        bool tamper;
        uint32 shockDelta;
        uint48 timestamp;
    }

    mapping(bytes32 => ConditionRecord[]) internal _conditionLogs;
    mapping(bytes32 => HardwareAnchor[]) internal _hardwareAnchors;

    event ConditionRecorded(bytes32 indexed batchId, int256 tempDeciC, uint256 humidityPct, bool breach);
    event ConditionsBatchRecorded(uint256 totalReadings);
    event HardwareAnchored(
        bytes32 indexed batchId,
        string deviceId,
        bytes32 indexed recordHash,
        int256 tempDeciC,
        uint256 humidityPct,
        bool tamper,
        uint256 shockDelta,
        uint256 timestamp
    );

    modifier onlyOracle() {
        require(
            hasRole(ORACLE_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "ColdChainMonitor: caller is not oracle or admin"
        );
        _;
    }

    function recordCondition(
        bytes32 batchId,
        int256 tempDeciC,
        uint256 humidityPct,
        bool breach
    ) external onlyOracle whenNotPaused {
        _conditionLogs[batchId].push(
            ConditionRecord(tempDeciC.toInt64(), humidityPct.toUint32(), breach, uint48(block.timestamp))
        );
        emit ConditionRecorded(batchId, tempDeciC, humidityPct, breach);
    }

    function recordConditionsBatch(
        bytes32[] calldata batchIds,
        int256[] calldata tempsDeciC,
        uint256[] calldata humsPct,
        bool[] calldata breaches
    ) external onlyOracle whenNotPaused {
        uint256 len = batchIds.length;
        require(
            len == tempsDeciC.length && len == humsPct.length && len == breaches.length,
            "ColdChainMonitor: length mismatch"
        );

        for (uint256 i = 0; i < len; i++) {
            _conditionLogs[batchIds[i]].push(
                ConditionRecord(
                    tempsDeciC[i].toInt64(),
                    humsPct[i].toUint32(),
                    breaches[i],
                    uint48(block.timestamp)
                )
            );
        }

        emit ConditionsBatchRecorded(len);
    }

    function anchorHardwareBatch(
        bytes32 batchId,
        string calldata deviceId,
        bytes32 recordHash,
        int256 tempDeciC,
        uint256 humidityPct,
        bool tamper,
        uint256 shockDelta
    ) external onlyOracle whenNotPaused {
        int64 t64 = tempDeciC.toInt64();
        uint32 h32 = humidityPct.toUint32();
        bool breach = tamper || (shockDelta > 0);

        _conditionLogs[batchId].push(ConditionRecord(t64, h32, breach, uint48(block.timestamp)));
        _hardwareAnchors[batchId].push(
            HardwareAnchor(deviceId, recordHash, t64, h32, tamper, shockDelta.toUint32(), uint48(block.timestamp))
        );

        emit ConditionRecorded(batchId, tempDeciC, humidityPct, breach);
        emit HardwareAnchored(batchId, deviceId, recordHash, tempDeciC, humidityPct, tamper, shockDelta, block.timestamp);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function getConditionCount(bytes32 batchId) external view returns (uint256) {
        return _conditionLogs[batchId].length;
    }

    function getConditionRecord(bytes32 batchId, uint256 index) external view returns (
        int256 tempDeciC,
        uint256 humidityPct,
        bool breach,
        uint256 timestamp
    ) {
        require(index < _conditionLogs[batchId].length, "ColdChainMonitor: index out of bounds");
        ConditionRecord storage r = _conditionLogs[batchId][index];
        return (r.tempDeciC, r.humidityPct, r.breach, r.timestamp);
    }

    function getConditionRecords(bytes32 batchId) external view returns (ConditionRecord[] memory) {
        return _conditionLogs[batchId];
    }

    function getHardwareAnchors(bytes32 batchId) external view returns (HardwareAnchor[] memory) {
        return _hardwareAnchors[batchId];
    }
}
