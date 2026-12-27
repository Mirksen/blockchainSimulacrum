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
// *Valentic, Mirko  12.07.2021    separated & outsourced hard coded parameters into new file "config.js"
// *Valentic, Mirko  24.07.2021    implemented audit functionality to be controlled by config.js parameter
*/

// declaring dependency on own library
const { Blockchain } = require("./blockchain");
const config = require("./config");

// initialazing a new Blockchain instance
const kryptoCurrency = new Blockchain(
  config.name,
  config.miningDifficulty,
  config.blockReward,
  config.halvingEvent
);

// adding participants to the Blockchain network
kryptoCurrency.addParticipants(...config.participants);

// declaring which participants are mining
const miners = config.miners;
kryptoCurrency.setMiner(...miners);

// iterate through the blockchain to get the balance for the participants
kryptoCurrency.calculateBalanceAll();

// iterate through all different phases of calculation enrichment of the blockchain: every defined array in config.js creates a new block which is a simple representation of aggregated transactions at a time
for (const transactionArray of config.transactions) {
  // create Transactions with Signer, Sender, Recipient, Amount & Reference and add them to the mempool as first transactions
  for (const transaction in transactionArray) {
    kryptoCurrency.createTx(...transactionArray[transaction]);
  }
  // trigger the mining process which grabs all  sent transactions from the mempool, finds the next valid block hash (aka mining) and appends it to the existing blockchain after the last valid block
  kryptoCurrency.mineNextBlock();
  // iterate through the blockchain again to get the new balance after the transactions went through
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
