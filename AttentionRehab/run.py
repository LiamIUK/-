"""启动入口：python run.py"""
import os
import sys

import uvicorn

if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    display = "127.0.0.1" if host in ("0.0.0.0", "::") else host

    print("=" * 52)
    print("  注意力康复训练系统  v0.2")
    print(f"  打开浏览器访问: http://{display}:{port}")
    if host in ("0.0.0.0", "::"):
        print("  当前监听所有网卡，局域网设备可用本机 IP 访问")
    print("  按 Ctrl+C 停止服务")
    print("=" * 52)
    uvicorn.run("backend.main:app", host=host, port=port, reload=False)
