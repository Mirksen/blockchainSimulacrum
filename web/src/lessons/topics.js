// What the lessons consist of, small enough for the start of the app: its hints count them.
// The challenge asks for one prediction per topic; the fee pair is an experiment of its own.
export const topics = ['fees', 'fork', 'power', 'halving'];
export const experiments = [...topics, 'fee-boost'];
export const EXPERIMENT_COUNT = experiments.length;
export const PREDICTION_COUNT = topics.length;
