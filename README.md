# Christmas Day

独立的静态 Three.js 应用。网页入口是 `index.html`。场景、相册和界面使用可直接阅读的 JavaScript、HTML 与 CSS。发布包保留本项目此前制作的手势、仙女棒和玫瑰模块，以及署名清单中的三种玫瑰素材。

## 上传到 GitHub Pages

1. 解压发布包，打开解压出的文件夹。
2. 在自己的 GitHub 账号下创建一个公开仓库。添加一个初始 README 以建立 `main` 分支。
3. 进入仓库的 **Add file → Upload files**，把发布包中的文件和完整的 `roses` 文件夹上传到仓库根目录。仓库页面应直接看到 `index.html`。保留 `.nojekyll`。如果 Finder 隐藏了它，可以在仓库里通过 **Create new file** 单独创建。
4. 打开 **Settings → Pages**，选 **Deploy from a branch → main → /(root)** 并保存。部署结束后用 **Visit site** 打开链接。

本项目无需 npm、构建命令或后端。可以使用相同网址加 `?lite=1` 以降低绘制负担。摄像头由浏览器授权，HTTPS 页面才能在普通手机浏览器中请求摄像头。

## 操作

- 鼠标或触屏左右拖动一次穿过玫瑰花海。也可以开启摄像头挥手，或跳过入场。
- 握拳收拢后横移，旋转圣诞树、雪地和玫瑰花园。张手后横移，轮转照片。
- 相册中上滑锁定并原地放大 5 倍，下滑恢复。进入锁定后摄像头仍继续显示。
- 设置面板支持添加照片、调节两种手势灵敏度，以及选择本机音乐文件。照片保存在当前浏览器的 IndexedDB，音乐仅在当前页面会话中使用。本发布版默认显示 26 张经确认公开的照片，并在首次操作入场页面时尝试播放获授权发布的背景音乐。设置面板可暂停、继续播放或调节音量。
- 测试时可在网址后加 `?gesture-test=1`，使用屏幕上的模拟手势按钮。

## 素材

- Three.js 的 MIT 许可证见 `roses/THREE-LICENSE.txt`。
- 写实玫瑰模型的作者、来源、许可证和适配方式见 `roses/scanned-models/credits.txt`。其中 Piano Rose 只用于符合其 **CC BY-NC 4.0** 条件的非商业场景。
- MediaPipe Hands 在用户开启摄像头时从 jsDelivr 加载固定版本，手部图像在浏览器中处理。

## 自拍预览

Face Landmarker 使用本地加载的 MediaPipe Tasks Vision 0.10.21 和 Google Face Landmarker v1 模型。运行时许可见 `selfie-engine/LICENSE.txt`。摄像头帧与关键点在客户端处理。
