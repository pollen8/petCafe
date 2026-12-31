import {
  formatErrors,
  validateProjectWithOverrides,
} from "../projectDataLoader.ts";

const { issues, errors, warnings } = await validateProjectWithOverrides();

if (issues.length > 0) {
  console.log(formatErrors(issues));
}

if (errors.length > 0) {
  console.error(
    `\nProject validation failed with ${errors.length} error(s) and ${warnings.length} warning(s).`
  );
  process.exit(1);
}

console.log(
  `Project validation passed with no errors and ${warnings.length} warning(s).`
);
