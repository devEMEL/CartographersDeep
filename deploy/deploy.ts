import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployed = await deploy("CartographersDeep", {
    from: deployer,
    log: true,
  });

  console.log(`CartographersDeep contract: ${deployed.address}`);

  const contract = await hre.ethers.getContractAt("CartographersDeep", deployed.address);
  const epoch = await contract.currentEpoch();
  if (epoch === 0n) {
    const tx = await contract.startEpoch();
    const receipt = await tx.wait();
    console.log(`Started epoch 1 (tx: ${tx.hash}, gasUsed: ${receipt?.gasUsed.toString()})`);
  } else {
    console.log(`Active epoch already initialized: ${epoch.toString()}`);
  }
};

export default func;
func.id = "deploy_cartographersDeep";
func.tags = ["CartographersDeep"];
