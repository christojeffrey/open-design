import type { IconName } from "../core/icons";
import type { CommandId } from "./commands";
import type { Tool } from "./ui.atoms";

export type ToolbarTool = { tool: Tool; icon: IconName; commandId: CommandId };

export type ToolButtonProps = { toolbarTool: ToolbarTool; isActive: boolean };

export type ComponentPickerProps = { anchor: DOMRect; canInsert: boolean; onClose: () => void };
