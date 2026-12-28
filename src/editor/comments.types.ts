import type { ReactNode } from "react";
import type { Comment, Reply } from "../core/comments";
import type { Point, Size } from "../core/geometry";
import type { Rect } from "./boxes";
import type { LayoutBox } from "./layout.types";
import type { DraftComment } from "./ui.atoms";

export type CommentLayerProps = { boxes: LayoutBox[]; toScreen: (rect: Rect) => Rect; canvasSize: Size };

export type CommentPinProps = { comment: Comment; position: Point; isOpen: boolean; onClick: () => void };

export type CommentPopoverProps = { position: Point; children: ReactNode; label: string };

export type NewCommentPopoverProps = { draft: DraftComment; pin: Point; position: Point };

export type CommentComposerProps = { placeholder: string; submit: string; onPost: (text: string) => void };

export type CommentMessageProps = { message: Pick<Reply, "by" | "at" | "text"> };

export type CommentThreadPopoverProps = { pageName: string; comment: Comment; position: Point };

export type CommentRowProps = { pageName: string; comment: Comment; isActive: boolean; isFrameMissing: boolean };
