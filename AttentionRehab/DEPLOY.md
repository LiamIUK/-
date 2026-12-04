# 部署给别人

## 最短路径

1. 把整个文件夹压缩发给对方（或直接用 `dist\AttentionRehab-v0.1.zip`）
2. 对方解压到任意目录（路径尽量不要有空格）
3. 双击 `install.bat` 安装依赖（首次需要联网）
4. 双击 `start.bat`，浏览器打开 <http://127.0.0.1:8000>

演示数据不用带，打开首页点「载入演示数据」即可生成。

## 对方电脑需要什么

- Windows（macOS / Linux 也能跑，用 `python run.py`）
- Python 3.10 或更高版本，安装时勾选 **Add Python to PATH**
- 首次安装依赖需要网络；之后离线可用

检查 Python：

```bat
python --version
```

## 打包时不要带的东西

| 内容 | 原因 |
| --- | --- |
| `data\attention_rehab.db` | 里面有本机患者数据；不带则对方从空库开始 |
| `__pycache__\` | Python 缓存，没用 |
| `screenshots\` | 演示截图，可选 |
| `dist\` | 打包目录本身，避免递归 |

如果希望对方打开就有演示数据，可以保留数据库文件，但要注意里面可能有真实患者信息。

## 局域网访问（多台电脑用）

默认只监听本机，其他人访问不到。需要局域网访问时：

```bat
set HOST=0.0.0.0
python run.py
```

然后对方访问 `http://你的IP:8000`（用 `ipconfig` 查看 IPv4 地址）。

注意：
- Windows 防火墙可能弹窗，选择「允许访问」
- 系统没有登录和权限控制，**不要直接暴露到公网**
- 真实多用户场景应加账号体系，并换成 PostgreSQL / MySQL

## 换端口

```bat
set PORT=8080
python run.py
```

## 数据备份与迁移

所有数据都在 `data\attention_rehab.db` 一个文件里：

- 备份：停止服务后复制该文件
- 迁移：把文件放到对方机器的 `data\` 目录
- 重置：停止服务后删除该文件，重启自动建空库

## 常见问题

**双击 start.bat 一闪而过**
在文件夹里按住 Shift + 右键 →「在此处打开 PowerShell」，运行 `python run.py` 看报错。

**提示 python 不是内部或外部命令**
Python 没加入 PATH，重装并勾选 Add Python to PATH。

**端口被占用**
换端口：`set PORT=8001 && python run.py`

**pip 安装很慢**
`install.bat` 已内置清华镜像回退；也可以手动：
`python -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple`

**没有网络怎么装依赖**
在有网的机器上执行：
`python -m pip download -r requirements.txt -d wheels`
把 `wheels` 文件夹一起打包，对方执行：
`python -m pip install --no-index --find-links=wheels -r requirements.txt`

## 如果要做成真正的“服务”

当前是演示级部署。正式一点可以：

- 用 Nginx / Caddy 反向代理 + HTTPS
- 用 `uvicorn --workers 2` 或 gunicorn 跑多进程
- 用 systemd / Windows 服务 / Docker 做开机自启
- 加登录、角色权限、审计日志、数据库备份
- 加隐私声明与数据脱敏（涉及未成年人数据时尤其重要）
