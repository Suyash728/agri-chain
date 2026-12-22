require("@nomicfoundation/hardhat-toolbox");
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../backend/.env") });

const HARDHAT_0_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

function normalizeKey(raw) {
  const k = (raw || "").trim();
  if (!k) return "";
  return k.startsWith("0x") ? k : `0x${k}`;
}

function resolveAmoyConfig() {
  let amoyEnv = {};
  const amoyEnvPath = path.resolve(__dirname, "../.env.amoy");
  if (fs.existsSync(amoyEnvPath)) {
    amoyEnv = dotenv.parse(fs.readFileSync(amoyEnvPath, "utf8"));
  }

  const cliOrEnvKey = normalizeKey(process.env.AMOY_PRIVATE_KEY || process.env.PRIVATE_KEY);
  const amoyFileKey = normalizeKey(amoyEnv.PRIVATE_KEY);
  const selectedKey =
    cliOrEnvKey && cliOrEnvKey.toLowerCase() !== HARDHAT_0_KEY.toLowerCase()
      ? cliOrEnvKey
      : (amoyFileKey || cliOrEnvKey || HARDHAT_0_KEY);

  const rawAmoyRpc = (process.env.AMOY_RPC_URL || amoyEnv.AMOY_RPC_URL || "").trim();
  const rpc =
    !rawAmoyRpc || rawAmoyRpc.includes("rpc-amoy.polygon.technology")
      ? "https://polygon-amoy-bor-rpc.publicnode.com"
      : rawAmoyRpc;

  return { selectedKey, rpc };
}

const { selectedKey: AMOY_PRIVATE_KEY, rpc: AMOY_RPC } = resolveAmoyConfig();

module.exports = {
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 } }
  },
  networks: {
    localhost: {
      url: "http://127.0.0.1:8545"
    },
    hardhat: {},
    amoy: {
      url: AMOY_RPC,
      chainId: 80002,
      accounts: [AMOY_PRIVATE_KEY]
    }
  },
  paths: {
    sources: "contracts",
    tests: "test",
    cache: "cache",
    artifacts: "artifacts"
  }
};
