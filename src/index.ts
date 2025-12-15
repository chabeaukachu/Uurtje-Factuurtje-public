/**
 * Placeholder entrypoint for development.
 * The real application wiring will land in later tasks.
 */
export function main(): void {
  // Keep side effects minimal; acts as a smoke check for dev script.
  console.log("AI Factuur-Assistent scaffold ready.");
}

if (require.main === module) {
  main();
}
