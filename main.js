"use strict";

/*
// * Created by  :    Valentic, Mirko
// * on          :    2021, CS50
// * Project     :    blockchain simulacrum
// *
// * Content     :    Building a Blockchain with Proof-of-work mechanism
// *
// *********************************************************************
// * Change History:
// * Author      Date      Change
// *----------------------------------------------------------
// *Valentic, Mirko  07.06.2021    first version
// *Valentic, Mirko  12.07.2021    seperated & outsourced hard coded parameters into new file "config.js"
// *Valentic, Mirko  24.07.2021    implemented audit functionality to be controlled by config.js parameter
*/

const usage = `Usage: node main.js [difficulty] [log]
  difficulty   Integer from 0 to 64 (default 3)
  log          true, false, 1 or 0 (default false)
Example: node main.js 3 true`;

if (require.main === module && process.argv.slice(2).some(arg => arg === "--help" || arg === "-h")) {
  console.log(usage);
  process.exit(0);
}

let config;
try {
  config = require("./config");
} catch (error) {
  if (require.main !== module || error.code !== "ERR_CLI_OPTION") throw error;
  console.error(error.message);
  console.error(usage);
  process.exit(1);
}

// declaring dependencie on own library
const { Blockchain } = require("./blockchain");

// Spreading a single name would treat each letter as a separate participant or miner.
if (!Array.isArray(config.participants)) {
  throw new Error("config.participants must be an array of names.");
}
if (!Array.isArray(config.miners)) {
  throw new Error("config.miners must be an array of names.");
}

// Check the whole timeline before mining. The ledger validates each payment's values.
if (!Array.isArray(config.transactions)) {
  throw new Error("config.transactions must be an array of blocks.");
}
for (const [block, payments] of config.transactions.entries()) {
  if (!Array.isArray(payments)) {
    throw new Error(`config.transactions[${block}] must be an array of payments. Use [] for an empty block.`);
  }
  for (const [index, payment] of payments.entries()) {
    if (!Array.isArray(payment) || payment.length !== 6 || payment.includes(undefined)) {
      throw new Error(
        `config.transactions[${block}][${index}] must be [signer, sender, recipient, amount, fee, reference].`
      );
    }
  }
}

// initialazing a new Blockchain instance
const kryptoCurrency = new Blockchain(
  config.name,
  config.miningDifficulty,
  config.blockReward,
  config.halvingEvent
);

// adding particpants to the Blockchain network
kryptoCurrency.addParticipants(...config.participants);

// declaring which participants are mining
kryptoCurrency.setMiner(...config.miners);

// iterate through the blockchain to get the balance for the participants
kryptoCurrency.calculateBalanceAll();

for (const payments of config.transactions) {
  for (const payment of payments) {
    kryptoCurrency.createTx(...payment);
  }
  kryptoCurrency.mineNextBlock();
  kryptoCurrency.calculateBalanceAll();
}

// OPTIONAL FEATURE //
// SECURITY DEEP DIVE //

// Change a signed payment after mining. An empty batch only has a miner reward.
if (config.tamperTry === true) {
  const payment = kryptoCurrency.blockArray
    .flatMap((block) => block.transactions)
    .find((tx) => tx.sender !== null);
  if (!payment) {
    throw new Error("tamperTry requires at least one payment in config.transactions.");
  }
  payment.amount = payment.amount === 2 ? 3 : 2;
}

if (config.audit === true) {
  for (const block in kryptoCurrency.blockArray) {
    for (const transaction in kryptoCurrency.blockArray[block].transactions) {
      console.log(
        JSON.stringify(
          kryptoCurrency.blockArray[block].transactions[transaction],
          null,
          4
        )
      );
      console.log(
        JSON.stringify(
          kryptoCurrency.blockArray[block].transactions[transaction].isValid(),
          null,
          4
        )
      );
    }
  }
  // single check all transactions
  for (const block in kryptoCurrency.blockArray) {
    for (const transactions in kryptoCurrency.blockArray[block].transactions) {
      console.log(
        `Block ${block}; Transaction; ${transactions}; ${JSON.stringify(
          kryptoCurrency.blockArray[block].transactions[transactions].isValid(),
          null,
          4
        )}`
      );
    }
  }
}

// aggregated security checks on transactions and blocks
console.log(`AUDIT`);
console.log(`All transactions valid: ${kryptoCurrency.areTxValid()}`);
console.log(`All blocks valid: ${kryptoCurrency.areBlocksValid()}`);

//
//
//
//
