import Image from "next/image";
import Link from "next/link";

/** Brand logo above the sign-in / sign-up headings; links back to the landing page. */
export function AuthLogo() {
  return (
    <Link
      href="/"
      aria-label="Tenure home"
      className="inline-block rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#188182]"
    >
      <Image
        src="/images/logo-dark.png"
        alt="Tenure"
        width={872}
        height={224}
        priority
        className="h-9 w-auto dark:hidden"
      />
      <Image
        src="/images/logo-light.png"
        alt="Tenure"
        width={872}
        height={224}
        priority
        className="hidden h-9 w-auto dark:block"
      />
    </Link>
  );
}
