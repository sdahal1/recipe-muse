// Copies the recipe images committed in data/images to public/recipe-images, so each
// deployment serves the images that came with its recipes.json. Runs before dev and build.
import { cpSync, existsSync, rmSync } from "node:fs";

const from = "data/images";
const to = "public/recipe-images";
rmSync(to, { recursive: true, force: true });
if (existsSync(from)) {
  cpSync(from, to, { recursive: true });
  console.log(`Copied ${from} to ${to}`);
}
