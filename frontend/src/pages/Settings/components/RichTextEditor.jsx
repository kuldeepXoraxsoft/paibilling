import React, { useState } from "react";
import {
  Box,
  Button,
  Divider,
  HStack,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Popover,
  PopoverArrow,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  Select,
  Text,
  Textarea,
  Tooltip,
  useDisclosure,
} from "@chakra-ui/react";
import { Extension } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextStyle from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import FontFamily from "@tiptap/extension-font-family";
import {
  MdCode,
  MdFormatAlignCenter,
  MdFormatAlignJustify,
  MdFormatAlignLeft,
  MdFormatAlignRight,
  MdFormatBold,
  MdFormatClear,
  MdFormatColorFill,
  MdFormatColorText,
  MdFormatItalic,
  MdFormatListBulleted,
  MdFormatListNumbered,
  MdFormatQuote,
  MdFormatUnderlined,
  MdHorizontalRule,
  MdLink,
  MdRedo,
  MdStrikethroughS,
  MdUndo,
} from "react-icons/md";
import { FiChevronDown } from "react-icons/fi";
import { INPUT_PROPS } from "../Constants";

// ─── custom font-size extension (rides on TextStyle) ─────────────────────────

const FontSize = Extension.create({
  name: "fontSize",
  addOptions() {
    return { types: ["textStyle"] };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el) => el.style.fontSize || null,
            renderHTML: (attrs) => (attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize:
        (size) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: size }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

const FONT_SIZES = ["12px", "13px", "14px", "16px", "18px", "20px", "24px", "28px"];
// Email-safe stacks only (clients substitute anything else unpredictably)
const FONT_FAMILIES = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Tahoma", value: "Tahoma, Geneva, sans-serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "'Times New Roman', Times, serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

// ─── small toolbar pieces ────────────────────────────────────────────────────

const ToolButton = ({ label, icon, active, onClick, disabled }) => (
  <Tooltip label={label} hasArrow fontSize="xs" openDelay={400}>
    <IconButton
      aria-label={label}
      icon={<Icon as={icon} boxSize="18px" />}
      size="sm"
      variant="ghost"
      borderRadius="6px"
      minW="30px"
      bg={active ? "blue.100" : "transparent"}
      color={active ? "blue.700" : "gray.700"}
      onMouseDown={(e) => e.preventDefault()} // keep the editor selection
      onClick={onClick}
      isDisabled={disabled}
    />
  </Tooltip>
);

const ColorTool = ({ label, icon, color, onPick }) => (
  <Tooltip label={label} hasArrow fontSize="xs" openDelay={400}>
    <Box
      as="label"
      position="relative"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      w="30px"
      h="32px"
      borderRadius="6px"
      cursor="pointer"
      color="gray.700"
      _hover={{ bg: "gray.100" }}
    >
      <Icon as={icon} boxSize="18px" />
      <Box position="absolute" bottom="4px" left="7px" right="7px" h="3px" borderRadius="2px" bg={color} />
      <input
        type="color"
        aria-label={label}
        value={color}
        onChange={(e) => onPick(e.target.value)}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }}
      />
    </Box>
  </Tooltip>
);

const LinkTool = ({ editor }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [url, setUrl] = useState("");

  const handleOpen = () => {
    setUrl(editor.getAttributes("link").href || "");
    onOpen();
  };

  const apply = () => {
    let href = url.trim();
    if (!href) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      if (!/^(https?:|mailto:|tel:)/i.test(href)) href = `https://${href}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    onClose();
  };

  return (
    <Popover isOpen={isOpen} onClose={onClose} isLazy placement="bottom-start">
      <PopoverTrigger>
        <Box as="span" display="inline-block">
          <ToolButton label="Link" icon={MdLink} active={editor.isActive("link")} onClick={handleOpen} />
        </Box>
      </PopoverTrigger>
      <PopoverContent w="300px">
        <PopoverArrow />
        <PopoverBody>
          <Input
            {...INPUT_PROPS}
            autoFocus
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                apply();
              }
            }}
          />
          <HStack mt={2} justify="flex-end" spacing={2}>
            {editor.isActive("link") && (
              <Button
                size="xs"
                variant="ghost"
                colorScheme="red"
                onClick={() => {
                  editor.chain().focus().extendMarkRange("link").unsetLink().run();
                  onClose();
                }}
              >
                Remove
              </Button>
            )}
            <Button size="xs" colorScheme="blue" onClick={apply}>
              Apply
            </Button>
          </HStack>
        </PopoverBody>
      </PopoverContent>
    </Popover>
  );
};

/** "{ } Insert variable" dropdown. Reused for the subject line. */
export const VariableMenu = ({ variables = [], onInsert, size = "sm" }) => (
  <Menu isLazy>
    <MenuButton
      as={Button}
      size={size}
      variant="outline"
      rightIcon={<FiChevronDown />}
      fontWeight={500}
      borderRadius="8px"
      onMouseDown={(e) => e.preventDefault()}
    >
      {"{ } Insert variable"}
    </MenuButton>
    <MenuList maxH="300px" overflowY="auto" zIndex={20}>
      {variables.map((v) => (
        <MenuItem key={v.name} onClick={() => onInsert(v.name)}>
          <Box>
            <Text fontSize="13px" fontFamily="mono" color="blue.700">{`{{${v.name}}}`}</Text>
            <Text fontSize="11px" color="gray.500">
              {v.description}
            </Text>
          </Box>
        </MenuItem>
      ))}
    </MenuList>
  </Menu>
);

const Sep = () => <Divider orientation="vertical" h="22px" mx={1} borderColor="gray.300" />;

const SELECT_PROPS = { ...INPUT_PROPS, size: "sm", h: "30px", fontSize: "12px", w: "auto" };

// ─── toolbar ─────────────────────────────────────────────────────────────────

const Toolbar = ({ editor, variables, sourceMode, onToggleSource }) => {
  if (!editor) return null;

  const textStyle = editor.getAttributes("textStyle");
  const blockValue = editor.isActive("heading", { level: 1 })
    ? "h1"
    : editor.isActive("heading", { level: 2 })
      ? "h2"
      : editor.isActive("heading", { level: 3 })
        ? "h3"
        : "p";

  const setBlock = (v) => {
    const chain = editor.chain().focus();
    if (v === "p") chain.setParagraph().run();
    else chain.setHeading({ level: Number(v.slice(1)) }).run();
  };

  return (
    <HStack
      spacing={0.5}
      flexWrap="wrap"
      rowGap={1}
      px={2}
      py={1.5}
      bg="gray.50"
      borderBottomWidth="0.5px"
      borderColor="gray.200"
    >
      {!sourceMode && (
        <>
          <ToolButton label="Undo" icon={MdUndo} onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} />
          <ToolButton label="Redo" icon={MdRedo} onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} />
          <Sep />

          <Select {...SELECT_PROPS} value={blockValue} onChange={(e) => setBlock(e.target.value)} aria-label="Text style">
            <option value="p">Paragraph</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
          </Select>
          <Select
            {...SELECT_PROPS}
            value={textStyle.fontFamily || ""}
            onChange={(e) => {
              const v = e.target.value;
              if (v) editor.chain().focus().setFontFamily(v).run();
              else editor.chain().focus().unsetFontFamily().run();
            }}
            aria-label="Font"
            ml={1}
          >
            <option value="">Font</option>
            {FONT_FAMILIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
          <Select
            {...SELECT_PROPS}
            value={textStyle.fontSize || ""}
            onChange={(e) => {
              const v = e.target.value;
              if (v) editor.chain().focus().setFontSize(v).run();
              else editor.chain().focus().unsetFontSize().run();
            }}
            aria-label="Font size"
            ml={1}
          >
            <option value="">Size</option>
            {FONT_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Sep />

          <ToolButton label="Bold (Ctrl+B)" icon={MdFormatBold} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} />
          <ToolButton label="Italic (Ctrl+I)" icon={MdFormatItalic} active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} />
          <ToolButton label="Underline (Ctrl+U)" icon={MdFormatUnderlined} active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()} />
          <ToolButton label="Strikethrough" icon={MdStrikethroughS} active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()} />
          <ColorTool label="Text colour" icon={MdFormatColorText} color={textStyle.color || "#000000"} onPick={(c) => editor.chain().focus().setColor(c).run()} />
          <ColorTool
            label="Highlight"
            icon={MdFormatColorFill}
            color={editor.getAttributes("highlight").color || "#ffff00"}
            onPick={(c) => editor.chain().focus().setHighlight({ color: c }).run()}
          />
          <Sep />

          <ToolButton label="Align left" icon={MdFormatAlignLeft} active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()} />
          <ToolButton label="Align centre" icon={MdFormatAlignCenter} active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()} />
          <ToolButton label="Align right" icon={MdFormatAlignRight} active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()} />
          <ToolButton label="Justify" icon={MdFormatAlignJustify} active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()} />
          <Sep />

          <ToolButton label="Bullet list" icon={MdFormatListBulleted} active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()} />
          <ToolButton label="Numbered list" icon={MdFormatListNumbered} active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
          <ToolButton label="Quote" icon={MdFormatQuote} active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
          <ToolButton label="Divider line" icon={MdHorizontalRule} onClick={() => editor.chain().focus().setHorizontalRule().run()} />
          <LinkTool editor={editor} />
          <ToolButton label="Clear formatting" icon={MdFormatClear} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} />
          <Sep />
        </>
      )}

      <VariableMenu
        variables={variables}
        size="xs"
        onInsert={(name) => {
          if (sourceMode) return;
          editor.chain().focus().insertContent(`{{${name}}}`).run();
        }}
      />
      <Box flex={1} />
      <ToolButton label={sourceMode ? "Back to visual editor" : "Edit HTML source"} icon={MdCode} active={sourceMode} onClick={onToggleSource} />
    </HStack>
  );
};

// ─── editor ──────────────────────────────────────────────────────────────────

const EDITOR_STYLES = {
  "& .ProseMirror": {
    outline: "none",
    padding: "12px 14px",
    fontSize: "14px",
    lineHeight: 1.6,
    fontFamily: "Arial, Helvetica, sans-serif",
    color: "#333",
  },
  "& .ProseMirror p": { margin: "0 0 12px" },
  "& .ProseMirror h1": { fontSize: "22px", fontWeight: 700, margin: "0 0 12px" },
  "& .ProseMirror h2": { fontSize: "18px", fontWeight: 700, margin: "0 0 12px" },
  "& .ProseMirror h3": { fontSize: "16px", fontWeight: 700, margin: "0 0 12px" },
  "& .ProseMirror ul, & .ProseMirror ol": { paddingLeft: "24px", margin: "0 0 12px" },
  "& .ProseMirror blockquote": { borderLeft: "3px solid #d1d5db", paddingLeft: "12px", color: "#4b5563", margin: "0 0 12px" },
  "& .ProseMirror a": { color: "#2563eb", textDecoration: "underline" },
  "& .ProseMirror hr": { border: "none", borderTop: "1px solid #d1d5db", margin: "12px 0" },
};

/**
 * Controlled rich-text editor that emits sanitisable HTML.
 * Remount it (via `key`) when you want to load completely different content.
 */
const RichTextEditor = ({ value, onChange, variables = [], minHeight = "220px", label }) => {
  const [sourceMode, setSourceMode] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ code: false, codeBlock: false }),
      Underline,
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Link.configure({ openOnClick: false, autolink: true }),
    ],
    content: value || "",
    editorProps: { attributes: { "aria-label": label || "Email content" } },
    onUpdate: ({ editor: ed }) => onChange(ed.getHTML()),
  });

  // Leaving HTML-source mode: push the (possibly hand-edited) HTML back into the editor.
  const toggleSource = () => {
    if (sourceMode && editor) editor.commands.setContent(value || "", false);
    setSourceMode((v) => !v);
  };

  return (
    <Box borderWidth="0.5px" borderColor="gray.300" borderRadius="8px" bg="white" overflow="hidden">
      <Toolbar editor={editor} variables={variables} sourceMode={sourceMode} onToggleSource={toggleSource} />
      {sourceMode ? (
        <Textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          fontFamily="mono"
          fontSize="12px"
          border="none"
          borderRadius={0}
          minH={minHeight}
          resize="vertical"
          spellCheck={false}
          _focus={{ boxShadow: "none" }}
        />
      ) : (
        <Box minH={minHeight} sx={EDITOR_STYLES}>
          <EditorContent editor={editor} />
        </Box>
      )}
    </Box>
  );
};

export default RichTextEditor;