/** `import path from "x.css" with { type: "file" }` gives the path of the file, embedded in the `jd` executable. */
declare module "*.css" {
	const path: string;
	export default path;
}
