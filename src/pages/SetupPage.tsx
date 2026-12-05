import ZerospendSetup from '../components/auth/ZerospendSetup'

interface Props {
  onDone: () => void
}

export default function SetupPage({ onDone }: Props) {
  return <ZerospendSetup onDone={onDone} />
}
