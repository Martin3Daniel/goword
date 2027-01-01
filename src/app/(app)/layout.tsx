export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ maxWidth: 680, margin: "0 auto", minHeight: "100vh", paddingBottom: 90 }}>
      <main>{children}</main>
    </div>
  );
}
