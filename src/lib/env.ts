// Centralised env access (Vite exposes VITE_* vars via import.meta.env)
const rawStellarRpc = import.meta.env.VITE_STELLAR_RPC_URL as string | undefined

export const env = {
  maintenanceMode: String(import.meta.env.VITE_MAINTENANCE_MODE || '').toLowerCase() === 'true',
  privyAppId: import.meta.env.VITE_PRIVY_APP_ID as string,
  privyWebClient: import.meta.env.VITE_PRIVY_WEB_CLIENT as string,
  rpcFastUrl: (import.meta.env.VITE_RPCFAST_URL as string),
  zerospendUrl: import.meta.env.VITE_ZEROSPEND_URL as string,

  // Kora gasless relayer (Kora's fee-payer signer sponsors SOL; users pay in stablecoins)
  koraRpcUrl: (import.meta.env.VITE_KORA_RPC_URL as string) || 'https://kora-pay.onrender.com',

  // Circle CCTP (Iris attestation + fee API — public, no API key needed)
  circleApiKey: (import.meta.env.VITE_CIRCLE_API_KEY as string),
  circleApiBase: (import.meta.env.VITE_CIRCLE_API_BASE as string) || 'https://iris-api.circle.com',

  // CCTP domain IDs (Circle-assigned)
  cctpDomainBase: 6,
  cctpDomainSolana: 5,
  cctpDomainStellar: 27,
  cctpDomainPolygon: 7,
  cctpDomainArc: 26,

  // Base USDC (official Circle USDC on Base mainnet)
  baseUsdcAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',

  // Base RPC (Alchemy mainnet)
  baseRpcUrl: import.meta.env.VITE_BASE_RPC_URL as string,
  polygonRpcUrl: (import.meta.env.VITE_POLYGON_RPC_URL as string) || 'https://polygon-rpc.com',
  arcRpcUrl: (import.meta.env.VITE_ARC_RPC_URL as string) || 'https://rpc.mainnet.arc.io',

  polygonUsdcAddress: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  arcUsdcAddress: '0x3600000000000000000000000000000000000000',

  // Circle TokenMessengerV2 on Base (mainnet)
  baseTokenMessenger: '0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d',

  // Circle MessageTransmitterV2 on Base (mainnet)
  baseMessageTransmitter: '0x81D40F21F12A8F0E3252Bccb954D722d4c464B64',

  // Stellar Soroban RPC (contract calls) + Horizon (account balances)
  stellarRpcUrl: rawStellarRpc && !rawStellarRpc.includes('horizon')
    ? rawStellarRpc
    : 'https://mainnet.sorobanrpc.com',
  stellarHorizonUrl: 'https://horizon.stellar.org',

  // Stellar USDC SAC (mainnet) — the CCTP burn token on Stellar (7 decimals)
  stellarUsdcSac: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',

  // Stellar CCTP contracts (mainnet, domain 27)
  stellarTokenMessengerMinter: 'CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL',
  stellarMessageTransmitter: 'CACMENFFJPJMSDAJQLX4R7K3SFZIW2LJSE3R2UMLGSWHFHS353FVXAZV',
  stellarCctpForwarder: 'CBZL2IH7F6BIDAA3WBNXYKIXSATJGMSW7K5P5MJ6STX5RXN47TZJDF5T',

  // Solana USDC mint (mainnet, 6 decimals)
  solanaUsdcMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',

  // Solana CCTP programs (mainnet, domain 5)
  solanaMessageTransmitter: 'CCTPV2Sm4AdWt5296sk4P66VBZ7bEhcARwFaaS9YPbeC',
  solanaTokenMessengerMinter: 'CCTPV2vPZJS2u2BBsUoscuikbYjnpFmbFsvVuJdgUMQe',
} as const
