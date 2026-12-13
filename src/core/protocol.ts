export type NamedText = { name: string; text: string };

export type ProjectResponse = {
	root: string;
	css: string | null;
	cssError: string | null;
	cssVersion: number;
	system: string;
	author: string;
	pages: NamedText[];
	comments: NamedText[];
};

export type ServerMessage =
	| { type: "page"; name: string; text: string }
	| { type: "remove"; name: string }
	| { type: "comments"; name: string; text: string | null }
	| { type: "css"; version: number; error: string | null };
