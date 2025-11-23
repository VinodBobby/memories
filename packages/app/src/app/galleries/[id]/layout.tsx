export default function GalleryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Visit logging removed - now handled once per session in root layout
  return <>{children}</>;
}

