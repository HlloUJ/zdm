import {
  Boot,
  DomEditor,
  SlateEditor,
  SlateElement,
  SlateNode,
  SlateRange,
  SlateTransforms,
  type IDomEditor,
  type SlatePath,
  type Toolbar,
} from '@wangeditor/editor';
import videoModule from '@wangeditor/video-module';

type VideoAlignment = 'left' | 'center' | 'right';
type AlignedBlock = SlateElement & { textAlign?: VideoAlignment | 'justify'; videoAlignment?: VideoAlignment };
const isVideo = (node: SlateNode) => DomEditor.getNodeType(node) === 'video';

const alignedVideoType = 'aligned-product-video';
const videoBlock = 'div[data-w-e-type="video"]';
const isAlignment = (value: string | undefined): value is VideoAlignment =>
  value === 'left' || value === 'center' || value === 'right';

const videoRenderer = videoModule.renderElems![0];
const videoParser = videoModule.parseElemsHtml![0];
const videoSerializer = videoModule.elemsToHtml![0];

Boot.registerRenderElem({
  ...videoRenderer,
  renderElem(node, children, editor) {
    const vnode = videoRenderer.renderElem(node, children, editor);
    const { videoAlignment } = node as AlignedBlock;
    if (videoAlignment) {
      vnode.data = { ...vnode.data, attrs: { ...vnode.data?.attrs, 'data-product-video-align': videoAlignment } };
    }
    return vnode;
  },
});

Boot.registerParseElemHtml({
  selector: `div[data-w-e-type="${alignedVideoType}"]`,
  parseElemHtml(element, children, editor) {
    const node = videoParser.parseElemHtml(element, children, editor);
    const alignment = element.querySelector('video')?.style.textAlign;
    if (!Array.isArray(node) && isAlignment(alignment)) {
      (node as AlignedBlock).videoAlignment = alignment;
    }
    return node;
  },
});

Boot.registerElemToHtml({
  ...videoSerializer,
  elemToHtml(node, children, editor) {
    const html = videoSerializer.elemToHtml(node, children, editor);
    const { videoAlignment } = node as AlignedBlock;
    if (!videoAlignment || typeof html !== 'string') return html;

    // The existing rich-text allowlist preserves text-align. On the video element
    // itself it records the editor setting without changing read-only layout.
    const template = document.createElement('template');
    template.innerHTML = html;
    const video = template.content.querySelector('video');
    if (!video) return html;
    video.style.textAlign = videoAlignment;
    return template.innerHTML;
  },
});

export function prepareSavedVideoAlignment(body: HTMLElement, enabled: boolean) {
  for (const block of body.querySelectorAll(`div[data-w-e-type="${alignedVideoType}"]`)) {
    block.removeAttribute('data-w-e-type');
  }
  if (!enabled) return;
  for (const block of body.querySelectorAll(videoBlock)) {
    if (isAlignment(block.querySelector<HTMLVideoElement>(':scope > video')?.style.textAlign)) {
      block.setAttribute('data-w-e-type', alignedVideoType);
    }
  }
}

function selectedVideo(editor: IDomEditor, clickedPath: SlatePath | null | undefined) {
  if (clickedPath && SlateEditor.hasPath(editor, clickedPath)) {
    const node = SlateNode.get(editor, clickedPath);
    if (isVideo(node)) return [node, clickedPath] as const;
  }
  if (!editor.selection || !SlateRange.isCollapsed(editor.selection)) return;
  const entry = SlateEditor.void(editor);
  if (entry && isVideo(entry[0])) return entry;
}

function alignmentTargets(editor: IDomEditor, clickedPath: SlatePath | null | undefined) {
  const { selection } = editor;
  if (selection && SlateRange.isExpanded(selection)) {
    const blocks = Array.from(SlateEditor.nodes(editor, {
      at: selection,
      mode: 'lowest',
      voids: true,
      match: (node) => {
        if (!SlateElement.isElement(node) || editor.isInline(node)) return false;
        const type = DomEditor.getNodeType(node);
        return type === 'video' || (!editor.isVoid(node) && type !== 'pre' && type !== 'code');
      },
    }));
    // Keep the native paragraph operation for selections without video.
    return blocks.some(([node]) => isVideo(node)) ? blocks : [];
  }
  const video = selectedVideo(editor, clickedPath);
  return video ? [video] : [];
}

export function enableVideoAlignmentMenus(toolbar: Toolbar, clickedVideoPath: () => SlatePath | null | undefined) {
  const menus = toolbar.getMenus();
  for (const [key, alignment] of [
    ['justifyLeft', 'left'],
    ['justifyCenter', 'center'],
    ['justifyRight', 'right'],
  ] as const) {
    const menu = menus[key];
    const isDisabled = menu.isDisabled.bind(menu);
    const isActive = menu.isActive.bind(menu);
    const exec = menu.exec.bind(menu);
    menu.isDisabled = (editor) => !alignmentTargets(editor, clickedVideoPath()).length && isDisabled(editor);
    menu.isActive = (editor) => {
      const targets = alignmentTargets(editor, clickedVideoPath());
      if (!targets.length) return isActive(editor);
      return targets.every(([node]) => {
        const { textAlign, videoAlignment } = node as AlignedBlock;
        return ((isVideo(node) ? videoAlignment : textAlign) ?? 'left') === alignment;
      });
    };
    menu.exec = (editor, value) => {
      const targets = alignmentTargets(editor, clickedVideoPath());
      if (!targets.length) return exec(editor, value);
      SlateEditor.withoutNormalizing(editor, () => {
        for (const [node, path] of targets) {
          // An inline image follows its paragraph's alignment. Videos are independent blocks.
          const properties = isVideo(node) ? { videoAlignment: alignment } : { textAlign: alignment };
          SlateTransforms.setNodes<AlignedBlock>(editor, properties, { at: path, voids: true });
        }
      });
    };
  }
  toolbar.changeToolbarState();
}
