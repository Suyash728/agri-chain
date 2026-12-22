const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const { ethers, network } = hre;
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  const isLocal = ["hardhat", "localhost"].includes(network.name);

  if (!isLocal &&
      deployer.address.toLowerCase() === "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266") {
    throw new Error(`Refusing to deploy to ${network.name} with Hardhat's public account #0 key. ` +
      "Set PRIVATE_KEY to a dedicated, faucet-funded wallet.");
  }

  let nextNonce = isLocal ? null : await ethers.provider.getTransactionCount(deployer.address, "pending");
  let baseFeeGwei = 30n;
  if (!isLocal) {
    try {
      const latest = await ethers.provider.getBlock("latest");
      if (latest && latest.baseFeePerGas) {
        baseFeeGwei = (latest.baseFeePerGas + 999_999_999n) / 1_000_000_000n;
      }
    } catch (_) {}
  }

  async function txOpts() {
    if (isLocal) return {};
    const prioGwei = BigInt(process.env.AMOY_PRIORITY_FEE_GWEI || "26");
    const maxPriorityFeePerGas = ethers.parseUnits(prioGwei.toString(), "gwei");
    const maxFeePerGas = ethers.parseUnits((baseFeeGwei + prioGwei + 12n).toString(), "gwei");
    const opts = { maxPriorityFeePerGas, maxFeePerGas, nonce: nextNonce };
    nextNonce += 1;
    return opts;
  }

  console.log("===============================================================");
  console.log(` DEPLOYING AGRICHAIN V2 MODULAR CONTRACTS TO: ${network.name.toUpperCase()}`);
  console.log(` Deployer / Admin Account: ${deployer.address}`);
  console.log("===============================================================\n");

  // 1. Deploy INRWalletLedger
  console.log("1. Deploying INRWalletLedger...");
  const INRWalletLedger = await ethers.getContractFactory("INRWalletLedger");
  const walletLedger = await INRWalletLedger.deploy(await txOpts());
  await walletLedger.waitForDeployment();
  const walletLedgerAddr = await walletLedger.getAddress();
  console.log(`   INRWalletLedger deployed at: ${walletLedgerAddr}`);

  // 2. Deploy ProductRegistry
  console.log("2. Deploying ProductRegistry...");
  const ProductRegistry = await ethers.getContractFactory("ProductRegistry");
  const productRegistry = await ProductRegistry.deploy(await txOpts());
  await productRegistry.waitForDeployment();
  const registryAddr = await productRegistry.getAddress();
  console.log(`   ProductRegistry deployed at: ${registryAddr}`);

  // 3. Deploy CustodyTransfer linked to INRWalletLedger
  console.log("3. Deploying CustodyTransfer...");
  const CustodyTransfer = await ethers.getContractFactory("CustodyTransfer");
  const custodyTransfer = await CustodyTransfer.deploy(walletLedgerAddr, await txOpts());
  await custodyTransfer.waitForDeployment();
  const custodyAddr = await custodyTransfer.getAddress();
  console.log(`   CustodyTransfer deployed at: ${custodyAddr}`);

  // 4. Deploy ColdChainMonitor
  console.log("4. Deploying ColdChainMonitor...");
  const ColdChainMonitor = await ethers.getContractFactory("ColdChainMonitor");
  const coldChainMonitor = await ColdChainMonitor.deploy(await txOpts());
  await coldChainMonitor.waitForDeployment();
  const monitorAddr = await coldChainMonitor.getAddress();
  console.log(`   ColdChainMonitor deployed at: ${monitorAddr}`);

  // 5. Deploy PolicyConfig
  console.log("5. Deploying PolicyConfig...");
  const PolicyConfig = await ethers.getContractFactory("PolicyConfig");
  const policyConfig = await PolicyConfig.deploy(await txOpts());
  await policyConfig.waitForDeployment();
  const policyAddr = await policyConfig.getAddress();
  console.log(`   PolicyConfig deployed at: ${policyAddr}`);

  // 6. Grant SETTLER_ROLE on INRWalletLedger to CustodyTransfer
  console.log("\n6. Linking INRWalletLedger <-> CustodyTransfer & assigning RBAC roles...");
  const SETTLER_ROLE = await walletLedger.SETTLER_ROLE();
  await (await walletLedger.grantRole(SETTLER_ROLE, custodyAddr, await txOpts())).wait();

  const FARMER_ROLE = await productRegistry.FARMER_ROLE();
  const LOGISTICS_ROLE = await custodyTransfer.LOGISTICS_ROLE();
  const RETAILER_ROLE = await custodyTransfer.RETAILER_ROLE();
  const CONSUMER_ROLE = await custodyTransfer.CONSUMER_ROLE();
  const ORACLE_ROLE = await coldChainMonitor.ORACLE_ROLE();

  // Admin / relayer retains all operational roles for fallback execution
  await (await productRegistry.grantRole(FARMER_ROLE, deployer.address, await txOpts())).wait();
  await (await custodyTransfer.grantRole(FARMER_ROLE, deployer.address, await txOpts())).wait();
  await (await custodyTransfer.grantRole(LOGISTICS_ROLE, deployer.address, await txOpts())).wait();
  await (await custodyTransfer.grantRole(RETAILER_ROLE, deployer.address, await txOpts())).wait();
  await (await custodyTransfer.grantRole(CONSUMER_ROLE, deployer.address, await txOpts())).wait();
  await (await coldChainMonitor.grantRole(ORACLE_ROLE, deployer.address, await txOpts())).wait();

  // 5 single-entity canonical role accounts (Hardhat #0..#4 locally; distinct role ledger accounts on public nets)
  const derivePublicRoleAddr = (roleName) =>
    ethers.getAddress("0x" + ethers.keccak256(ethers.toUtf8Bytes(`agrichain-${network.name}-${roleName}-${deployer.address.toLowerCase()}`)).slice(26));

  const adminAddr = deployer.address;
  const farmerAddr = process.env.FARMER_ADDRESS || (isLocal && signers[1] ? signers[1].address : derivePublicRoleAddr("farmer"));
  const logisticsAddr = process.env.LOGISTICS_ADDRESS || (isLocal && signers[2] ? signers[2].address : derivePublicRoleAddr("logistics"));
  const darkStoreAddr = process.env.RETAILER_ADDRESS || (isLocal && signers[3] ? signers[3].address : derivePublicRoleAddr("darkstore"));
  const consumerAddr = process.env.CONSUMER_ADDRESS || (isLocal && signers[4] ? signers[4].address : derivePublicRoleAddr("consumer"));

  await (await productRegistry.grantRole(FARMER_ROLE, farmerAddr, await txOpts())).wait();
  await (await custodyTransfer.grantRole(FARMER_ROLE, farmerAddr, await txOpts())).wait();
  await (await custodyTransfer.grantRole(LOGISTICS_ROLE, logisticsAddr, await txOpts())).wait();
  await (await custodyTransfer.grantRole(RETAILER_ROLE, darkStoreAddr, await txOpts())).wait();
  await (await custodyTransfer.grantRole(CONSUMER_ROLE, consumerAddr, await txOpts())).wait();

  await (await walletLedger.setAllRoleAccounts(
    adminAddr,
    farmerAddr,
    logisticsAddr,
    darkStoreAddr,
    consumerAddr,
    await txOpts()
  )).wait();

  // Initial INR wallet balances in paise (Farmer: 0, operating buyers: ₹1,00,000 = 10,000,000 paise)
  const INITIAL_BUYER_PAISE = 10_000_000;
  await (await walletLedger.setWalletBalance(farmerAddr, 0, await txOpts())).wait();
  await (await walletLedger.setWalletBalance(logisticsAddr, INITIAL_BUYER_PAISE, await txOpts())).wait();
  await (await walletLedger.setWalletBalance(darkStoreAddr, INITIAL_BUYER_PAISE, await txOpts())).wait();
  await (await walletLedger.setWalletBalance(consumerAddr, INITIAL_BUYER_PAISE, await txOpts())).wait();

  console.log(`   Admin              : ${adminAddr}`);
  console.log(`   Farmer             : ${farmerAddr} (INR Wallet: ₹0.00)`);
  console.log(`   Logistics Manager  : ${logisticsAddr} (INR Wallet: ₹100,000.00)`);
  console.log(`   Dark Store Manager : ${darkStoreAddr} (INR Wallet: ₹100,000.00)`);
  console.log(`   Consumer           : ${consumerAddr} (INR Wallet: ₹100,000.00)`);

  // 7. Seed initial crop policies in PolicyConfig
  console.log("\n7. Seeding initial on-chain crop policies...");
  const defaultPolicies = [
    ["tomato", 20, 80, 85, 95],
    ["mango", 100, 150, 85, 90],
    ["wheat", 150, 250, 50, 70],
    ["potato", 40, 120, 85, 95],
    ["apple", -10, 40, 90, 95],
    ["banana", 120, 150, 85, 90],
    ["turmeric", 150, 250, 50, 70],
    ["strawberry", 0, 40, 90, 95],
  ];
  for (const [crop, minT, maxT, minH, maxH] of defaultPolicies) {
    await (await policyConfig.setPolicy(crop, minT, maxT, minH, maxH, await txOpts())).wait();
  }
  console.log("   Initial crop policies seeded.");

  const deploymentData = {
    network: network.name,
    chainId: network.config.chainId || 31337,
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    roles: {
      admin: adminAddr,
      farmer: farmerAddr,
      logistics: logisticsAddr,
      darkstore: darkStoreAddr,
      consumer: consumerAddr,
    },
    contracts: {
      INRWalletLedger: walletLedgerAddr,
      ProductRegistry: registryAddr,
      CustodyTransfer: custodyAddr,
      ColdChainMonitor: monitorAddr,
      PolicyConfig: policyAddr
    }
  };

  const outPath = path.join(__dirname, "..", "amoy-deployments.json");
  fs.writeFileSync(outPath, JSON.stringify(deploymentData, null, 2));
  console.log(`\n[OK] Deployment manifest written to: ${outPath}`);

  if (isLocal || process.env.WRITE_LOCAL_MANIFESTS === "true") {
    const backendOutPath = path.join(__dirname, "..", "..", "backend", "modular-deployments.json");
    fs.writeFileSync(backendOutPath, JSON.stringify(deploymentData, null, 2));
    console.log(`[OK] Backend deployment manifest written to: ${backendOutPath}`);

    const frontendOutPath = path.join(__dirname, "..", "..", "frontend", "src", "utils", "modular-deployments.json");
    fs.writeFileSync(frontendOutPath, JSON.stringify(deploymentData, null, 2));
    console.log(`[OK] Frontend deployment manifest written to: ${frontendOutPath}`);
  }

  console.log("\n===============================================================");
  console.log(" AGRICHAIN V2 MODULAR CONTRACTS DEPLOYMENT COMPLETE!");
  console.log("===============================================================");
}

main().catch((err) => {
  console.error("Deployment failed:", err);
  process.exit(1);
});
