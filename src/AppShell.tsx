/** Shared page shell (theme provider + toaster). Photography now lives in
 * the editorial surfaces themselves instead of a fixed page backdrop. */
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toaster";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      {children}
      <Toaster />
    </ThemeProvider>
  );
}
