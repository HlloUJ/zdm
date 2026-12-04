import {
  Boot,
  DomEditor,
  SlateEditor,
  SlateNode,
  SlateRange,
  SlateTransforms,
  type IDomEditor,
  type SlateElement,
  type SlatePath,
  type Toolbar,
} from '@wangeditor/editor';
import videoModule from '@wangeditor/video-module';

type VideoAlignment = 'left' | 'center' | 'right';
type AlignedVideo = SlateElement & { videoAlignment?: VideoAlignment };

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
    const { videoAlignment } = node as AlignedVideo;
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
      (node as AlignedVideo).videoAlignment = alignment;
    }
    return node;
  },
});

Boot.registerElemToHtml({
  ...videoSerializer,
  elemToHtml(node, children, editor) {
    const html = videoSerializer.elemToHtml(node, children, editor);
    const { videoAlignment } = node as AlignedVideo;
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
    if (DomEditor.getNodeType(node) === 'video') return [node, clickedPath] as const;
  }
  if (!editor.selection || !SlateRange.isCollapsed(editor.selection)) return;
  const entry = SlateEditor.void(editor);
  if (entry && DomEditor.getNodeType(entry[0]) === 'video') return entry;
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
    menu.isDisabled = (editor) => !selectedVideo(editor, clickedVideoPath()) && isDisabled(editor);
    menu.isActive = (editor) => {
      const video = selectedVideo(editor, clickedVideoPath());
      return video ? ((video[0] as AlignedVideo).videoAlignment ?? 'left') === alignment : isActive(editor);
    };
    menu.exec = (editor, value) => {
      const video = selectedVideo(editor, clickedVideoPath());
      if (!video) return exec(editor, value);
      SlateTransforms.setNodes<AlignedVideo>(editor, { videoAlignment: alignment }, { at: video[1], voids: true });
    };
  }
  toolbar.changeToolbarState();
}
