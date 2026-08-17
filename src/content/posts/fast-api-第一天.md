---
title: 'Fast API 第一天'
published: 2026-08-17
updated: 2026-08-17
tags: ["python", "FastAPI", "后端", "入门"]
category: '技术'
draft: false
lang: 'zh_CN'
pinned: false
author: '高晨枫'
comment: true
---
# Fast API 第一天

> FastAPI 是基于 Python 的高性能 API 开发框架，底层依托 Starlette 与 Pydantic，支持同步和异步编程，借助类型注解自动完成数据校验，还可自动生成交互式接口文档。

---

## 目录

- [环境与运行](#环境与运行)
- [路由基础](#路由基础)
- [路径参数与 Path 校验](#路径参数与-path-校验)
- [查询参数与 Query 分页](#查询参数与-query-分页)
- [请求体与 Pydantic 模型](#请求体与-pydantic-模型)
- [响应类型](#响应类型)
  - [返回 JSON](#返回-json)
  - [返回 HTML](#返回-html)
  - [返回纯文本](#返回纯文本)
  - [返回文件下载](#返回文件下载)
  - [返回图片](#返回图片)
  - [返回自定义状态码](#返回自定义状态码)
- [今日总结](#今日总结)

---

## 环境与运行

FastAPI 通常搭配 **uvicorn** 运行：

```bash
pip install fastapi uvicorn
uvicorn main:app --reload
```

`--reload` 会在代码变动时自动重启，开发时很方便。

---

## 路由基础

FastAPI 的路由写法很直观：`app` 后面跟请求方法（`get` / `post` 等），函数加 `async` 声明异步，保证高性能。

```python
from fastapi import FastAPI

app = FastAPI()

@app.get("/")
async def root():
    return {"message": "Hello World"}

@app.get("/hello/{name}")
async def say_hello(name: str):
    return {"message": f"Hello {name}"}
```

> [!NOTE]
>
> `async` 表示这是一个异步函数。FastAPI 底层用 Starlette 处理异步请求，不阻塞 I/O，所以并发性能好。

---

## 路径参数与 Path 校验

路径参数直接用 `{ }` 写在路由里，函数参数名对应即可。

```python
from fastapi import FastAPI, Path

@app.get("/book/{id}")
async def get_book(id: int = Path(..., gt=0, lt=101, description="书籍编号 0~100")):
    return {"id": id, "title": f"这是第 {id} 本书"}
```

> [!IMPORTANT]
>
> **Path 校验参数解释**
>
> - `...` — 表示该参数必填（省略号字面量）
> - `gt=0, lt=101` — 限制值范围 1~100
> - `min_length, max_length` — 字符串长度限制
> - `description` — 接口文档里显示的说明文字

类似的也可以校验字符串参数：

```python
@app.get("/author/{name}")
async def find_author(name: str = Path(..., min_length=2, max_length=10, description="输入书籍名称")):
    return {"msg": f"这是《{name}》的信息"}
```

> [!TIP]
>
> 路径参数一旦用 `Path(...)` 修饰，Swagger 文档里会自动标为必填，并且带上你写的校验规则。

---

## 查询参数与 Query 分页

查询参数就是 URL 里 `?key=value` 的形式，用 `Query` 修饰。

```python
from fastapi import FastAPI, Query

@app.get("/news/news_list")
async def get_news_list(skip: int = Query(..., gt=0, lt=101), limit: int = 10):
    return {"skip": skip, "limit": limit}
```

| 参数 | 含义 | 示例 |
| :--- | :--- | :--- |
| `skip` | 跳过的记录数（必填，1~100） | `/news/news_list?skip=10&limit=10` |
| `limit` | 每次返回的记录数，默认 10 | 可选，不传就是 10 |

> [!NOTE]
>
> 默认值写在函数参数里即可（如 `limit: int = 10`），前端不传这个参数就用默认值。

---

## 请求体与 Pydantic 模型

POST 请求需要传结构化数据，用 Pydantic 的 `BaseModel` 定义数据模型。

```python
from pydantic import BaseModel, Field

# 定义数据模型，即请求体的结构
class User(BaseModel):
    user_name: str = Field(..., max_length=10, min_length=3)  # 用户名：必填，3~10 字符
    password: str = Field(..., max_length=8, min_length=6)     # 密码：必填，6~8 字符

@app.post("/register")
async def register(user: User):  # user 参数的类型注解告诉 FastAPI 这是请求体
    return user  # 直接返回模型，FastAPI 自动转成 JSON
```

> [!IMPORTANT]
>
> **Field 校验说明**
>
> - `...` 表示必填
> - `min_length=3, max_length=10` — 用户名 3~10 个字符
> - `min_length=6, max_length=8` — 密码 6~8 个字符
>
> 校验不通过时，FastAPI 会自动返回 422 错误和具体的校验失败原因，不用自己写校验代码。

请求示例（POST `/register`）：

```json
{
  "user_name": "alice",
  "password": "123456"
}
```

---

## 响应类型

FastAPI 默认返回 JSON，但通过 `response_class` 或直接返回 Starlette 响应对象，可以返回各种格式。

### 返回 JSON

什么都不用做，默认就是 JSON：

```python
@app.get("/json_example")
async def get_json():
    # 返回字典 → FastAPI 自动转 JSON
    return {"name": "alice", "score": 95}
```

### 返回 HTML

```python
from starlette.responses import HTMLResponse

@app.get("/html", response_class=HTMLResponse)
async def get_html():
    # 直接返回 HTML 字符串
    return "<h1>返回成功</h1><p>这是 HTML 响应</p>"
```

> [!TIP]
>
> 改成 `response_class=HTMLResponse` 后，Swagger 文档里也会正确标注返回类型，前端调用时不必自己解析 JSON。

### 返回纯文本

```python
from starlette.responses import PlainTextResponse

@app.get("/text", response_class=PlainTextResponse)
async def get_text():
    return "这是一段纯文本内容"
```

### 返回文件下载

`FileResponse` 让用户直接下载服务器上的文件：

```python
from starlette.responses import FileResponse
import os

@app.get("/download/{filename}")
async def download_file(filename: str):
    # 构造文件路径（假设文件放在 downloads 文件夹下）
    file_path = f"./downloads/{filename}"
    
    # 检查文件是否存在，不存在返回 404
    if not os.path.exists(file_path):
        return {"error": "文件不存在"}
    
    # FileResponse 会自动设置 Content-Disposition 头，浏览器会弹出下载
    return FileResponse(
        path=file_path,
        filename=filename,           # 下载时显示的文件名
        media_type="application/octet-stream"  # 告诉浏览器这是二进制文件
    )
```

大文件下载用 `StreamingResponse`，边读边发，不占内存：

```python
from starlette.responses import StreamingResponse

@app.get("/large_download/{filename}")
async def download_large_file(filename: str):
    file_path = f"./downloads/{filename}"
    
    # 生成器函数：每次读 1MB 就 yield，不会把整个文件加载到内存
    def iter_file():
        with open(file_path, "rb") as f:
            while chunk := f.read(1024 * 1024):  # 每次读 1MB
                yield chunk
    
    return StreamingResponse(
        iter_file(),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
```

> [!NOTE]
>
> **FileResponse vs StreamingResponse**
>
> - 小文件（几 MB 以内）用 `FileResponse`，FastAPI 直接用系统调用发文件，性能最好
> - 大文件（几百 MB 以上）用 `StreamingResponse` + 生成器，不占内存
> - `media_type="application/octet-stream"` 告诉浏览器这是二进制文件，强制弹出下载

### 返回图片

浏览器直接显示图片，而不是下载：

```python
from starlette.responses import FileResponse

@app.get("/image/{image_name}")
async def get_image(image_name: str):
    image_path = f"./images/{image_name}"
    if not os.path.exists(image_path):
        return {"error": "图片不存在"}
    
    # media_type 设为图片格式，浏览器直接渲染显示
    return FileResponse(
        path=image_path,
        media_type="image/png"  # 根据实际格式：image/jpeg, image/gif 等
    )
```

### 返回自定义状态码

通过 `status_code` 参数自定义 HTTP 状态码：

```python
from fastapi import FastAPI, status

@app.post("/login", status_code=status.HTTP_200_OK)
async def login(user: User):
    # status_code 不写的话默认 200
    # 可以显式指定，语义更清晰
    if user.user_name == "admin" and user.password == "123456":
        return {"message": "登录成功"}
    else:
        return {"message": "用户名或密码错误"}
```

常用的状态码常量：

| 状态码 | 常量名 | 含义 |
| :--- | :--- | :--- |
| 200 | `HTTP_200_OK` | 请求成功 |
| 201 | `HTTP_201_CREATED` | 创建成功（POST 新增资源时推荐） |
| 204 | `HTTP_204_NO_CONTENT` | 删除成功，无返回内容 |
| 400 | `HTTP_400_BAD_REQUEST` | 请求参数错误 |
| 401 | `HTTP_401_UNAUTHORIZED` | 未认证 |
| 403 | `HTTP_403_FORBIDDEN` | 无权限 |
| 404 | `HTTP_404_NOT_FOUND` | 资源不存在 |
| 422 | `HTTP_422_UNPROCESSABLE_ENTITY` | 校验不通过（FastAPI 自动用这个） |
| 500 | `HTTP_500_INTERNAL_SERVER_ERROR` | 服务器内部错误 |

```python
from fastapi import status

@app.post("/items", status_code=status.HTTP_201_CREATED)
async def create_item():
    # 创建资源用 201，比默认 200 更规范
    return {"message": "创建成功"}

@app.delete("/items/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(id: int):
    # 删除成功后返回 204，不需要响应体
    return None  # 204 不允许有响应体，FastAPI 会自动忽略
```

---

## 今日总结

| 知识点 | 核心内容 | 对应导入 |
| :--- | :--- | :--- |
| **路由** | `@app.get/post(...)`，函数加 `async` | `from fastapi import FastAPI` |
| **路径参数** | `{id}` 写法，`Path` 做校验 | `from fastapi import Path` |
| **查询参数** | `?key=value`，`Query` 做校验 | `from fastapi import Query` |
| **请求体** | `BaseModel` 定义数据结构，`Field` 做校验 | `from pydantic import BaseModel, Field` |
| **响应 HTML** | `response_class=HTMLResponse` | `from starlette.responses import HTMLResponse` |
| **响应纯文本** | `response_class=PlainTextResponse` | `from starlette.responses import PlainTextResponse` |
| **响应文件下载** | `FileResponse` / `StreamingResponse` | `from starlette.responses import FileResponse, StreamingResponse` |
| **响应图片** | `FileResponse` + 对应 `media_type` | `from starlette.responses import FileResponse` |
| **自定义状态码** | `status_code=status.HTTP_xxx` | `from fastapi import status` |

