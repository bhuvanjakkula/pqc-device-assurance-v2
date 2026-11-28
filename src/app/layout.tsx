import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PQC Device Assurance v2 | Continuous Quantum-Safe Updateability Platform",
  description:
    "Real ELF/MCUboot binary analysis, 6-dimension hardware envelope modeling, Pareto PQC optimization, CycloneDX 1.6 CBOM, and Ed25519 signed regulatory attestations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-[#070b14] text-slate-100">
        {children}
      </body>
    </html>
  );
}
