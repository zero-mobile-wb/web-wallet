import { useOutletContext } from 'react-router-dom'

export type LayoutCtx = { onOpenZerospendSetup: () => void }

export function useLayout() {
  return useOutletContext<LayoutCtx>()
}