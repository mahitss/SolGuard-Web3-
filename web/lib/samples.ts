import type { EvaluateRequest } from "@solguard/sdk";

export interface SamplePreset {
  id: "benign-transfer" | "full-sol-drain" | "authority-and-approve";
  label: string;
  summary: string;
  payload: string;
}

const SIGNER = "SignerPubkey111111111111111111111111111111";
const ATTACKER = "AttackerPubkey1111111111111111111111111111";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const RECIPIENT = "Receiver1111111111111111111111111111111111111";

const benignTransfer: EvaluateRequest = {
  snapshot: {
    signer_pubkey: SIGNER,
    pre_sol_lamports: 1_000_000_000,
    post_sol_lamports: 998_500_000,
    has_incoming_asset_swap: false,
    instructions: [
      {
        program_id: SYSTEM_PROGRAM,
        instruction_name: "Transfer",
        destination: RECIPIENT,
      },
    ],
    cpi_calls: [],
    closed_token_accounts: [],
  },
  allowlist: [],
};

const fullSolDrain: EvaluateRequest = {
  snapshot: {
    signer_pubkey: SIGNER,
    pre_sol_lamports: 1_000_000_000,
    post_sol_lamports: 50_000_000,
    has_incoming_asset_swap: false,
    instructions: [],
    cpi_calls: [],
    closed_token_accounts: [],
  },
  allowlist: [],
};

// 10_000_000_000_000_000_000 stays below u64::MAX, above the engine's
// u64::MAX / 2 "unlimited" threshold, and round-trips exactly through JSON
// numbers in JavaScript.
const authorityAndApprove: EvaluateRequest = {
  snapshot: {
    signer_pubkey: SIGNER,
    pre_sol_lamports: 1_000_000_000,
    post_sol_lamports: 1_000_000_000,
    has_incoming_asset_swap: false,
    instructions: [
      {
        program_id: TOKEN_PROGRAM,
        instruction_name: "SetAuthority",
        authority_type: "MintTokens",
        authority_target: ATTACKER,
      },
      {
        program_id: TOKEN_PROGRAM,
        instruction_name: "ApproveChecked",
        delegate_amount: 10_000_000_000_000_000_000,
        spender: ATTACKER,
      },
    ],
    cpi_calls: [],
    closed_token_accounts: [],
  },
  allowlist: [],
};

function renderPayload(request: EvaluateRequest): string {
  return JSON.stringify(request, null, 2);
}

export const SAMPLE_PRESETS: readonly SamplePreset[] = [
  {
    id: "benign-transfer",
    label: "Benign Transfer",
    summary: "Routine SOL transfer with no authority changes or delegates.",
    payload: renderPayload(benignTransfer),
  },
  {
    id: "full-sol-drain",
    label: "Full SOL Drain",
    summary: "95% of the signer's SOL leaves without an incoming asset swap.",
    payload: renderPayload(fullSolDrain),
  },
  {
    id: "authority-and-approve",
    label: "Unauthorized SetAuthority + Unlimited Approve",
    summary:
      "Mint authority moves to an unknown address and an unlimited token delegation is granted.",
    payload: renderPayload(authorityAndApprove),
  },
];

export const DEFAULT_PRESET = SAMPLE_PRESETS[0]!;

export const MAX_REQUEST_BYTES = 1024 * 1024;
