export type Validator = {
  voteAccountPubkey: string;
  identityPubkey: string;
  activatedStake: number;
  version: string;
  delinquent: boolean;
  name: string;
  sfdp: boolean;
  sfdpState: string | null;
  autonomousSystemNumber: number | null;
  dataCenterKey: string | null;
  softwareClient: string | null;
  featureSet: number | null; // from the network's gossip file, matched on identityPubkey
};
