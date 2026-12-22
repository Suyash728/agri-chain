// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./AccessControlRoles.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

contract ProductRegistry is AccessControlRoles, Pausable {
    struct Batch {
        string cropName;
        string originFarm;
        uint256 harvestDate;
        uint256 quantityKg;
        uint256 basePricePaise;
        address farmer;
        bool exists;
    }

    struct DocumentRecord {
        string docType;
        string ipfsCid;
        uint256 timestamp;
    }

    mapping(bytes32 => Batch) public batches;
    mapping(bytes32 => DocumentRecord[]) internal _batchDocuments;

    event BatchRegistered(
        bytes32 indexed batchId,
        string cropName,
        uint256 quantityKg,
        uint256 basePricePaise,
        address indexed farmer
    );
    event BatchDocumentAnchored(bytes32 indexed batchId, string docType, string ipfsCid);

    modifier onlyFarmerOrAdmin() {
        require(
            hasRole(FARMER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "ProductRegistry: caller is not authorized as farmer or admin"
        );
        _;
    }

    function registerBatch(
        bytes32 batchId,
        string calldata cropName,
        string calldata originFarm,
        uint256 harvestDate,
        address farmer
    ) external onlyFarmerOrAdmin whenNotPaused {
        _register(batchId, cropName, originFarm, harvestDate, 0, 0, farmer);
    }

    function registerBatchWithDetails(
        bytes32 batchId,
        string calldata cropName,
        string calldata originFarm,
        uint256 harvestDate,
        uint256 quantityKg,
        uint256 basePricePaise,
        address farmer
    ) external onlyFarmerOrAdmin whenNotPaused {
        _register(batchId, cropName, originFarm, harvestDate, quantityKg, basePricePaise, farmer);
    }

    function _register(
        bytes32 batchId,
        string calldata cropName,
        string calldata originFarm,
        uint256 harvestDate,
        uint256 quantityKg,
        uint256 basePricePaise,
        address farmer
    ) internal {
        require(!batches[batchId].exists, "ProductRegistry: batch already exists");
        require(farmer != address(0), "ProductRegistry: zero farmer address");
        batches[batchId] = Batch(cropName, originFarm, harvestDate, quantityKg, basePricePaise, farmer, true);
        emit BatchRegistered(batchId, cropName, quantityKg, basePricePaise, farmer);
    }

    function setBatchDocument(
        bytes32 batchId,
        string calldata docType,
        string calldata ipfsCid
    ) external onlyFarmerOrAdmin whenNotPaused {
        require(batches[batchId].exists, "ProductRegistry: batch does not exist");
        _batchDocuments[batchId].push(DocumentRecord(docType, ipfsCid, block.timestamp));
        emit BatchDocumentAnchored(batchId, docType, ipfsCid);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function getBatchDocuments(bytes32 batchId) external view returns (DocumentRecord[] memory) {
        return _batchDocuments[batchId];
    }

    function getBatch(bytes32 batchId) external view returns (
        string memory cropName,
        string memory originFarm,
        uint256 harvestDate,
        address farmer,
        bool exists
    ) {
        Batch storage b = batches[batchId];
        return (b.cropName, b.originFarm, b.harvestDate, b.farmer, b.exists);
    }

    function getBatchDetails(bytes32 batchId) external view returns (
        string memory cropName,
        string memory originFarm,
        uint256 harvestDate,
        uint256 quantityKg,
        uint256 basePricePaise,
        address farmer,
        bool exists
    ) {
        Batch storage b = batches[batchId];
        return (b.cropName, b.originFarm, b.harvestDate, b.quantityKg, b.basePricePaise, b.farmer, b.exists);
    }

    function batchExists(bytes32 batchId) external view returns (bool) {
        return batches[batchId].exists;
    }
}
