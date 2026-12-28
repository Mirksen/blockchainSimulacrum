var config = {};

// name your new blockchain currency
config.name = "powfyicoin";
// Number can round a fraction to an integer, even to zero (1e-500).
// Check the digits after the decimal point shifted by the exponent.
function hasFraction(text) {
  const decimal = /^[+-]?(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!decimal) return false; // Other valid Number formats (hex, octal, binary) are integers.
  const [, whole, fraction = "", exponent = "0"] = decimal;
  const point = whole.length + Number(exponent);
  return /[1-9]/.test((whole + fraction).slice(Math.max(0, point)));
}

function invalidOption(message) {
  throw Object.assign(new Error(message), { code: "ERR_CLI_OPTION" });
}

// Each additional leading zero increases the expected work exponentially.
const difficulty = (process.argv[2] ?? "3").trim();
config.miningDifficulty = Number(difficulty);
if (!difficulty || !Number.isInteger(config.miningDifficulty) ||
    config.miningDifficulty < 0 || config.miningDifficulty > 64 || hasFraction(difficulty)) {
  invalidOption("Mining difficulty must be an integer between 0 and 64.");
}
// set the mining reward per block
config.blockReward = 3.125;
// set the amount of blocks after which the mining reward will be halvedo
config.halvingEvent = 2;
// Mining log to see hashing details
const logging = process.argv[3] ?? "false";
if (!["true", "false", "1", "0"].includes(logging)) {
  invalidOption("Mining log must be true, false, 1 or 0.");
}
config.miningLog = logging === "true" || logging === "1";
// for demonstration purposes we can airdrop "starting money" to all participants instead of naturally let it flow from the miners to the users like it would be economically correct for the beginning of a blockchain
config.startingBalance = 10;

//add the blockchain participants including miners (since the will have wallets, too)
config.participants = ["Mirksen", "Kate", "Bill", "Chris", "Minas"];
//declare the amount of miners. Coinbase transaction will be exclusively awarded to the first miner right now.
config.miners = ["Minas"];

// Each array represents one block. Use [] for a block with only the mining reward.
// Each payment is [signer, sender, recipient, amount, fee, reference].
config.transactions = [
  //FIRST BLOCK you can put n transactions here formatted as an array to be included in the first block
  // create Transactions with Signer, Sender, Recipient, Amount & Reference and add them to the mempool as first transactions
  [
    ["Mirksen", "Mirksen", "Kate", 1, 0.00000001, "Bill N°230411"],
    ["Bill", "Bill", "Chris", 5, 0.00000001, "BWM Cabrio 4 Series (2021)"],
  ],
  //SECOND BLOCK you can put n transactions here formatted as an array to be included in the second block
  // create Transactions with Signer, Sender, Recipient, Amount & Reference and add them to the mempool as further transactions for the second block
  [
    ["Mirksen", "Mirksen", "Kate", 8, 0.00000001, "N°281119"],
    ["Chris", "Chris", "Bill", 1.25, 0.00000001, "Refund: Broken Engine"],
  ],
  //THIRD BLOCK you can put n transactions here formatted as an array to be included in the third block
  // create Transactions with Signer, Sender, Recipient, Amount & Reference and add them to the mempool as further transactions for the third block
  [
    ["Kate", "Kate", "Minas", 0.2, 0.00000001, "Antminer S14"],
    ["Kate", "Kate", "Minas", 0.00498, 0.00000001, "Antminer S14 accessories"],
    ["Chris", "Chris", "Kate", 0.0000018, 0.00000001, "meal thursday"],
  ],
];
// list of blockhashes
config.blockHashes = [];

// list of stringified block times for log purposes
config.miningTimes = [];

// Counting blocks
config.blockCounter = 0;

// adds a detailed breakdown for every transaction and checks if the transaction is valid for every block. Additionally there is condensed result list at the end of the program
config.audit = false;
// Change the first signed payment to 2 coins (3 if already 2). Requires at least one payment.
config.tamperTry = false;

module.exports = config;
