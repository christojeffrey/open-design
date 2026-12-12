/** `import path from "x.css" with { type: "file" }` gives the path of the file, embedded in the `open-design` executable. */
declare module "*.css" {
	const path: string;
	export default path;
}
