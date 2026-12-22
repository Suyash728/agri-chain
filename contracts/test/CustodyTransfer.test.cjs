const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("CustodyTransfer (Atomic INR Settlement & Spoilage Degradation)", function () {
  let ledger, custodyContract;
  let admin, farmer, logistics, darkStore, consumer, unauthorized;
  const batchId = ethers.encodeBytes32String("BAT-CUST-001");
  const FARMER_ASK = 200_000;    // Rs. 2,000.00
  const LOGISTICS_ASK = 250_000; // Rs. 2,500.00
  const RETAIL_ASK = 300_000;    // Rs. 3,000.00

  beforeEach(async function () {
    [admin, farmer, logistics, darkStore, consumer, unauthorized] = await ethers.getSigners();

    const INRWalletLedger = await ethers.getContractFactory("INRWalletLedger");
    ledger = await INRWalletLedger.deploy();
    await ledger.waitForDeployment();

    const CustodyTransfer = await ethers.getContractFactory("CustodyTransfer");
    custodyContract = await CustodyTransfer.deploy(await ledger.getAddress());
    await custodyContract.waitForDeployment();

    // Link settler role to CustodyTransfer
    const SETTLER_ROLE = await ledger.SETTLER_ROLE();
    await ledger.grantRole(SETTLER_ROLE, await custodyContract.getAddress());

    // Configure role accounts and starting balances (Rs. 100,000 each for buyers)
    await ledger.setAllRoleAccounts(admin.address, farmer.address, logistics.address, darkStore.address, consumer.address);
    await ledger.setWalletBalance(farmer.address, 0);
    await ledger.setWalletBalance(logistics.address, 10_000_000);
    await ledger.setWalletBalance(darkStore.address, 10_000_000);
    await ledger.setWalletBalance(consumer.address, 10_000_000);

    // Grant custody roles
    await custodyContract.grantRole(await custodyContract.FARMER_ROLE(), farmer.address);
    await custodyContract.grantRole(await custodyContract.LOGISTICS_ROLE(), logistics.address);
    await custodyContract.grantRole(await custodyContract.RETAILER_ROLE(), darkStore.address);
    await custodyContract.grantRole(await custodyContract.CONSUMER_ROLE(), consumer.address);

    await custodyContract.connect(farmer).initializeCustodyWithPrice(batchId, farmer.address, FARMER_ASK);
  });

  it("initializes custody in REGISTERED state with farmer asking price", async function () {
    const c = await custodyContract.getCustodyDetails(batchId);
    expect(c.currentHolder).to.equal(farmer.address);
    expect(c.state).to.equal(0);
    expect(c.farmerBasePricePaise).to.equal(BigInt(FARMER_ASK));
    expect(c.activePricePaise).to.equal(BigInt(FARMER_ASK));
    expect(c.exists).to.be.true;
  });

  it("settles INR wallets atomically on each forward custody transfer", async function () {
    // 1. Farmer -> Logistics Manager (settles FARMER_ASK = 200,000 paise)
    await expect(
      custodyContract.connect(logistics).transferCustody(batchId, logistics.address, 1, LOGISTICS_ASK)
    )
      .to.emit(custodyContract, "CustodyTransferred")
      .and.to.emit(ledger, "TransactionSettled");

    expect(await ledger.balanceOf(farmer.address)).to.equal(200_000n);
    expect(await ledger.balanceOf(logistics.address)).to.equal(10_000_000n - 200_000n);

    // 2. Logistics Manager -> Dark Store Manager (settles LOGISTICS_ASK = 250,000 paise)
    await custodyContract.connect(darkStore).transferCustody(batchId, darkStore.address, 2, RETAIL_ASK);
    expect(await ledger.balanceOf(logistics.address)).to.equal(10_000_000n - 200_000n + 250_000n);
    expect(await ledger.balanceOf(darkStore.address)).to.equal(10_000_000n - 250_000n);

    // 3. Dark Store Manager lists AT_RETAIL (self-transfer: no wallet movement)
    await custodyContract.connect(darkStore).transferCustody(batchId, darkStore.address, 3, RETAIL_ASK);
    expect(await ledger.balanceOf(darkStore.address)).to.equal(10_000_000n - 250_000n);

    // 4. Consumer purchases (AT_RETAIL -> SOLD, settles RETAIL_ASK = 300,000 paise)
    await custodyContract.connect(consumer).transferCustody(batchId, consumer.address, 4, 0);
    expect(await ledger.balanceOf(darkStore.address)).to.equal(10_000_000n - 250_000n + 300_000n);
    expect(await ledger.balanceOf(consumer.address)).to.equal(10_000_000n - 300_000n);

    const history = await custodyContract.getCustodyHistory(batchId);
    expect(history.length).to.equal(5);
    expect(history[4].settledPaise).to.equal(BigInt(RETAIL_ASK));
  });

  it("records spoilage remarks on-chain and degrades active selling price automatically", async function () {
    // Farmer -> Logistics Manager (Logistics asks 250,000 paise)
    await custodyContract.connect(logistics).transferCustody(batchId, logistics.address, 1, LOGISTICS_ASK);

    // Logistics reports 20% (2000 bps) spoilage -> 250,000 - 50,000 = 200,000 paise
    await expect(
      custodyContract.connect(logistics).reportSpoilage(batchId, 2000, "Minor compressor fluctuation; 20% bruising")
    )
      .to.emit(custodyContract, "SpoilageReported")
      .withArgs(
        batchId,
        "Logistics Manager",
        logistics.address,
        1,
        2000,
        250_000,
        200_000,
        50_000,
        "Minor compressor fluctuation; 20% bruising",
        (v) => v > 0
      )
      .and.to.emit(custodyContract, "PriceDegraded")
      .withArgs(batchId, 250_000, 200_000, 50_000, (v) => v > 0);

    // Dark Store settles at degraded price (200,000 paise instead of 250,000)
    await custodyContract.connect(darkStore).transferCustody(batchId, darkStore.address, 2, 240_000);
    expect(await ledger.balanceOf(darkStore.address)).to.equal(10_000_000n - 200_000n);

    // Dark Store reports additional 25% (2500 bps) expiry markdown -> 240,000 - 60,000 = 180,000 paise
    await custodyContract.connect(darkStore).reportSpoilage(batchId, 2500, "Near expiry clearance markdown");

    // Consumer purchases at degraded 180,000 paise
    await custodyContract.connect(consumer).transferCustody(batchId, consumer.address, 4, 0);
    expect(await ledger.balanceOf(consumer.address)).to.equal(10_000_000n - 180_000n);

    const logs = await custodyContract.getSpoilageRecords(batchId);
    expect(logs.length).to.equal(2);
    expect(logs[0].reporterRole).to.equal("Logistics Manager");
    expect(logs[1].reporterRole).to.equal("Dark Store Manager");

    const details = await custodyContract.getCustodyDetails(batchId);
    expect(details.isSpoiled).to.be.true;
    expect(details.totalSpoilageDeductionPaise).to.equal(110_000n);
  });

  it("reverts unauthorized custody transfers, backward transitions, and unauthorized spoilage reports", async function () {
    await expect(
      custodyContract.connect(unauthorized).transferCustody(batchId, unauthorized.address, 1, 1000)
    ).to.be.revertedWith("CustodyTransfer: requires LOGISTICS_ROLE");

    await expect(
      custodyContract.connect(logistics).reportSpoilage(batchId, 1000, "Too early")
    ).to.be.revertedWith("CustodyTransfer: batch not yet dispatched");

    await custodyContract.connect(logistics).transferCustody(batchId, logistics.address, 1, LOGISTICS_ASK);

    await expect(
      custodyContract.connect(unauthorized).reportSpoilage(batchId, 1000, "Unauthorized")
    ).to.be.revertedWith("CustodyTransfer: caller cannot report spoilage");

    await expect(
      custodyContract.connect(logistics).transferCustody(batchId, farmer.address, 0, 1000)
    ).to.be.revertedWith("CustodyTransfer: no backward or identical transitions");
  });
});
