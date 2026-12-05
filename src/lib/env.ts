// Centralised env access (Vite exposes VITE_* vars via import.meta.env)
export const env = {
  privyAppId: import.meta.env.VITE_PRIVY_APP_ID as string,
  privyWebClient: import.meta.env.VITE_PRIVY_WEB_CLIENT as string,
  rpcFastUrl: import.meta.env.VITE_RPCFAST_URL as string,
  zerospendUrl: import.meta.env.VITE_ZEROSPEND_URL as string,
} as const
