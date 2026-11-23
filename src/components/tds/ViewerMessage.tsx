/** Centred status line used while the TDS viewer loads or fails. */
export default function ViewerMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-neutral-600">
      {children}
    </div>
  );
}
