import {
  formatErrors,
  validateAllProjects,
} from "../projectDataLoader.ts";

const { manifest: assetManifest, games, library } = await validateAllProjects();
let totalErrors = 0;
let totalWarnings = 0;

if (assetManifest.issues.length > 0) {
  console.log("\n[asset manifest]");
  console.log(formatErrors(assetManifest.issues));
}
totalErrors += assetManifest.errors.length;
totalWarnings += assetManifest.warnings.length;
if (assetManifest.errors.length === 0) {
  console.log(
    `Asset manifest passed with 0 errors and ${assetManifest.warnings.length} warning(s).`
  );
}

for (const game of games) {
  if (game.issues.length > 0) {
    console.log(`\n[game ${game.gameId}]`);
    console.log(formatErrors(game.issues));
  }
  totalErrors += game.errors.length;
  totalWarnings += game.warnings.length;
  if (game.errors.length === 0) {
    console.log(
      `Game "${game.gameId}" passed with 0 errors and ${game.warnings.length} warning(s).`
    );
  }
}

if (library.issues.length > 0) {
  console.log("\n[common library]");
  console.log(formatErrors(library.issues));
}
totalErrors += library.errors.length;
totalWarnings += library.warnings.length;
if (library.errors.length === 0) {
  console.log(
    `Common library passed with 0 errors and ${library.warnings.length} warning(s).`
  );
}

if (totalErrors > 0) {
  console.error(
    `\nProject validation failed with ${totalErrors} error(s) and ${totalWarnings} warning(s).`
  );
  process.exit(1);
}

console.log(
  `\nProject validation passed with no errors and ${totalWarnings} warning(s).`
);
