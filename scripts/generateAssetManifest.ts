import {
  GENERATED_MANIFEST_FILE,
  writeAssetManifest,
} from "../assetManifest.ts";
import { formatValidationIssues } from "../src/validation/projectValidator.ts";

const { issues } = writeAssetManifest();
if (issues.length > 0) {
  console.error(formatValidationIssues(issues));
}
const errors = issues.filter((issue) => issue.severity === "error");
if (errors.length > 0) {
  console.error(
    `Asset manifest generation failed with ${errors.length} error(s).`
  );
  process.exit(1);
}
console.log(
  `Generated ${GENERATED_MANIFEST_FILE} with ${issues.length} warning(s).`
);
