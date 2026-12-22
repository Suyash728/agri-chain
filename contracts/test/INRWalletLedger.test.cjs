const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("INRWalletLedger (On-Chain Paise Ledger & Atomic Settlement)", function () {
  let ledger;
  let admin, farmer, logistics, darkStore, consumer, settler, unauthorized;

  beforeEach(async function () {
    [admin, farmer, logistics, darkStore, consumer, settler, unauthorized] = await ethers.getSigners();
    const INRWalletLedger = await ethers.getContractFactory("INRWalletLedger");
    ledger = await INRWalletLedger.deploy();
    await ledger.waitForDeployment();

    const SETTLER_ROLE = await ledger.SETTLER_ROLE();
    await ledger.grantRole(SETTLER_ROLE, settler.address);

    await ledger.setAllRoleAccounts(
      admin.address,
      farmer.address,
      logistics.address,
      darkStore.address,
      consumer.address
    );
    await ledger.setWalletBalance(farmer.address, 0);
    await ledger.setWalletBalance(logistics.address, 500_000); // Rs. 5,000
    await ledger.setWalletBalance(darkStore.address, 500_000);
    await ledger.setWalletBalance(consumer.address, 500_000);
  });

  it("tracks role accounts and initial balances in integer paise", async function () {
    const [fBal, lBal, dBal, cBal] = await ledger.getAllRoleBalances();
    expect(fBal).to.equal(0n);
    expect(lBal).to.equal(500_000n);
    expect(dBal).to.equal(500_000n);
    expect(cBal).to.equal(500_000n);
  });

  it("allows admin to fund and reset wallets, and reverts for unauthorized callers", async function () {
    await expect(ledger.connect(admin).fundWallet(farmer.address, 100_000))
      .to.emit(ledger, "WalletFunded")
      .withArgs(farmer.address, 100_000, 100_000, (v) => v > 0);

    expect(await ledger.balanceOf(farmer.address)).to.equal(100_000n);

    await expect(
      ledger.connect(unauthorized).fundWallet(farmer.address, 50_000)
    ).to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");
  });

  it("atomically debits buyer and credits seller during settlement", async function () {
    const batchId = ethers.encodeBytes32String("BAT-WALLET-1");
    await expect(
      ledger.connect(settler).settleTransfer(batchId, logistics.address, farmer.address, 200_000, "IN_TRANSIT")
    )
      .to.emit(ledger, "TransactionSettled")
      .withArgs(batchId, logistics.address, farmer.address, 200_000, 300_000, 200_000, "IN_TRANSIT", (v) => v > 0);

    expect(await ledger.balanceOf(logistics.address)).to.equal(300_000n);
    expect(await ledger.balanceOf(farmer.address)).to.equal(200_000n);
  });

  it("reverts settlement on insufficient buyer balance or unauthorized settler", async function () {
    const batchId = ethers.encodeBytes32String("BAT-WALLET-2");
    await expect(
      ledger.connect(settler).settleTransfer(batchId, logistics.address, farmer.address, 999_999, "IN_TRANSIT")
    ).to.be.revertedWith("INRWalletLedger: insufficient buyer balance");

    await expect(
      ledger.connect(unauthorized).settleTransfer(batchId, logistics.address, farmer.address, 10_000, "IN_TRANSIT")
    ).to.be.revertedWith("INRWalletLedger: caller is not authorized settler");
  });

  it("blocks settlement when paused", async function () {
    const batchId = ethers.encodeBytes32String("BAT-WALLET-3");
    await ledger.connect(admin).pause();
    await expect(
      ledger.connect(settler).settleTransfer(batchId, logistics.address, farmer.address, 10_000, "IN_TRANSIT")
    ).to.be.revertedWithCustomError(ledger, "EnforcedPause");
  });
});
