# 第三方组件与素材说明

本项目不下载或打包任何远程运行时素材。正式页面中的纹理由 `src/render/textures.js` 在本地、按固定种子生成；圣诞树、雪地、森林、礼盒、缎带与蝴蝶结均由 `src/` 中的代码程序化构建。

| 组件 / 素材 | 版本 / 来源 | 授权 |
| --- | --- | --- |
| three.js | `three@0.187.0`，npm | MIT，见 `node_modules/three/LICENSE` |
| GSAP | `gsap@3.15.1`，npm | GreenSock Standard License；Webflow 收购后对商业用途也免费，详见 gsap.com 与包内说明 |
| N8AO | `n8ao@2.1.2`，npm | CC0 1.0 Universal，见 `node_modules/n8ao/LICENSE` |
| postprocessing | `postprocessing@6.39.6`，npm | zlib License，见 `node_modules/postprocessing/LICENSE.md` |
| Vite | `vite@8.4.6`，npm | MIT，见 `node_modules/vite/LICENSE.md` |
| vite-plugin-singlefile | `vite-plugin-singlefile@2.3.4`，npm | MIT，见 `node_modules/vite-plugin-singlefile/LICENSE` |
| Playwright Core（仅测试） | `playwright-core@1.66.1`，npm | Apache-2.0 |
| Noto Serif SC（网页字体子集） | `notofonts/noto-cjk`，经本地子集化 | SIL Open Font License 1.1，全文见 `src/assets/fonts/NotoSerifSC-LICENSE.txt` |
| Cormorant Garamond（网页字体子集） | Google Fonts，经本地子集化 | SIL Open Font License 1.1，全文见 `src/assets/fonts/CormorantGaramond-LICENSE.txt` |
| 《Jingle Bells》旋律与自编八音盒编曲 | 传统公有领域旋律；`src/audio/MusicBox.js` 为原创 Web Audio 合成编曲 | 旋律为公有领域；合成代码归本项目所有 |

字体子集由 `fontTools` 在本地生成，只保留界面文案、默认与常见收件人字符范围；极少数不在子集内的汉字会回退到系统衬线字体。字体原始大文件没有进入打包产物。
