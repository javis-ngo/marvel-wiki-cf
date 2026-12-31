# Marvel Wiki Viewer (Cloudflare Pages)

Static site lấy dữ liệu từ MediaWiki API của Marvel Database (Fandom), không cần database.

## Cấu trúc
```
marvel-wiki-cf/
├── public/            # static site (deploy thư mục này)
│   ├── index.html
│   ├── app.js         # router + gọi API + render
│   ├── style.css
│   └── _headers       # CSP / security headers cho Cloudflare Pages
└── functions/
    └── api.js         # Pages Function: proxy /api -> marvel.fandom.com/api.php (có cache edge)
```

## Chạy local
```bash
npx wrangler pages dev public
# mở http://localhost:8788
```

## Cloudflare Pages
```bash
https://marvel-wiki-cf.ngotriduc0411.workers.dev/
```

## Các route
| URL | Nội dung | API dùng |
|---|---|---|
| `#/` | Thống kê + danh mục chính | `meta=siteinfo`, `prop=categoryinfo` |
| `#/search?q=...` | Tìm kiếm | `list=search`, gợi ý: `action=opensearch` |
| `#/wiki/<Title>` | Bài viết (có infobox, ảnh) | `action=parse` |
| `#/category/<Tên>` | Danh sách trang trong danh mục | `list=categorymembers` |
| `#/random` | Bài ngẫu nhiên | `list=random` |

## Nếu proxy bị Fandom chặn (HTTP 403)
Đổi `USE_PROXY = false` trong `public/app.js` để trình duyệt gọi thẳng Fandom với `origin=*`.

## Giấy phép
Văn bản Fandom theo CC BY-SA; hình ảnh thuộc chủ sở hữu. Giữ phần ghi nguồn ở footer và link "Xem trên Fandom".
