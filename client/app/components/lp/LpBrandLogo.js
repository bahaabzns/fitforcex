import Image from "next/image";

// The logo in the landing nav and footer. FitForce's own logo is a bundled file and keeps next/image;
// a partner's logo lives on object storage (any host), so it renders as a plain <img>.
export default function LpBrandLogo({ logo, name, height, priority = false }) {
    if (logo.external) {
        // eslint-disable-next-line @next/next/no-img-element -- partner-uploaded, already re-encoded server-side
        return <img src={logo.src} alt={name} style={{ height, width: "auto", maxWidth: 220, objectFit: "contain" }} />;
    }
    return <Image src={logo.src} alt={name} width={120} height={32} priority={priority} style={{ height, width: "auto" }} />;
}
