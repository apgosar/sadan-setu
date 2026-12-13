import Image from 'next/image'

/** The product mark (the Neev family mark). It is the same file as the browser tab icon. */
export default function AppLogo({ className }: { className: string }) {
  return <Image src="/icon.svg" alt="" width={44} height={44} className={className} priority />
}
