import type { Metadata } from 'next'

export const metadata: Metadata = {
  alternates: {
    canonical: 'https://builtek.app/register',
  },
}

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
