# vn-skills

> Dạy AI agent của bạn làm việc với VietQR, hóa đơn điện tử, địa chỉ mới 34 tỉnh… chỉ bằng một lệnh.

[English](README.md) · **[Bắt đầu nhanh trong 5 phút](docs/quickstart.vi.md)**

Các coding agent (Claude Code, Codex, Cursor…) hay làm sai nghiệp vụ Việt Nam: bịa mã BIN ngân hàng, dùng 63 tỉnh và
quận/huyện đã bỏ, đọc số tiền bằng chữ sai, nhầm âm lịch Việt Nam với Trung Quốc. **vn-skills** sửa việc đó bằng ba lớp
trên cùng một lõi chạy offline:

| Lớp              | Là gì                                                                      | Cài                                                 |
| ---------------- | -------------------------------------------------------------------------- | --------------------------------------------------- |
| **Agent Skills** | `skills/*/SKILL.md` theo chuẩn [Agent Skills](https://agentskills.io)      | copy thư mục vào chỗ chứa skill của agent           |
| **CLI**          | `@vn-skills/cli` — `npx -y @vn-skills/cli …` (xuất JSON cho agent)         | không cần cài; skill tự gọi                         |
| **MCP server**   | `@vn-skills/mcp` — cùng bộ hàm, dạng MCP tool                              | `claude mcp add vn-skills -- npx -y @vn-skills/mcp` |
| **Thư viện**     | `@vn-skills/core` — TypeScript thuần, không gọi mạng, dữ liệu đóng gói sẵn | `npm i @vn-skills/core`                             |

**Là gì:** bộ công cụ chạy offline, không cần tài khoản hay API key; tạo, đọc và kiểm tra payload và ảnh VietQR. **Không phải:** cổng thanh toán. vn-skills không thu tiền, không xác nhận giao dịch chuyển khoản và không gọi API của ngân hàng hay NAPAS; hãy dùng kèm một cổng thanh toán cho việc đó.

<!-- TODO: GIF — agent tạo VietQR + đổi địa chỉ trong 15 giây -->

## Các skill

| Skill                                                  | Làm gì                                                                                                                        | Ví dụ                                                                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [`vietqr`](skills/vietqr/SKILL.md)                     | Tạo/đọc chuỗi VietQR (NAPAS 247, EMVCo), CRC16, xuất PNG/SVG, tra BIN ngân hàng                                               | `vn-skills vietqr build --bank VCB --account 0011001234567 --amount 500000 --note "don 123" --out qr.png` |
| [`vn-address`](skills/vn-address/SKILL.md)             | Chuẩn hóa địa chỉ; đổi địa chỉ cũ (63 tỉnh, có huyện) sang mới (34 tỉnh, 2 cấp, từ 01/07/2025)                                | `vn-skills address convert "P. Bến Nghé, Q.1, TP.HCM"` → `Phường Sài Gòn, Thành phố Hồ Chí Minh`          |
| [`vn-tax-id`](skills/vn-tax-id/SKILL.md)               | Kiểm tra MST offline (10/13 số, chữ số kiểm tra, hậu tố chi nhánh; CCCD 12 số)                                                | `vn-skills taxid validate 0100233488-001`                                                                 |
| [`vn-id`](skills/vn-id/SKILL.md)                       | Kiểm tra/giải mã CCCD 12 số (tỉnh, giới tính, năm sinh) và định dạng CMND 9 số offline                                        | `vn-skills id parse 048090123456`                                                                         |
| [`vn-phone`](skills/vn-phone/SKILL.md)                 | Chuẩn hóa số điện thoại (+84, đầu số 11 số cũ), nhà mạng theo đầu số, mã vùng cố định                                         | `vn-skills phone 0912345678`                                                                              |
| [`vn-holidays`](skills/vn-holidays/SKILL.md)           | Lịch nghỉ lễ, Tết chính thức từng năm (thông báo, nghỉ bù, hoán đổi), kiểm tra ngày làm việc, cộng N ngày làm việc            | `vn-skills holidays add 2026-02-12 3`                                                                     |
| [`vn-money-words`](skills/vn-money-words/SKILL.md)     | Đọc số tiền bằng chữ (tiếng Anh với `--en`) (nghìn/ngàn, lẻ/linh, mốt/lăm/tư, tỷ tỷ; văn bản → TTS)                           | `vn-skills money words 1200000` → `một triệu hai trăm nghìn đồng`                                         |
| [`vn-lunar`](skills/vn-lunar/SKILL.md)                 | Dương ↔ âm lịch, tháng nhuận, can chi, Tết, ngày lễ (thuật toán thiên văn Meeus, UTC+7)                                       | `vn-skills lunar tet 2027` → `2027-02-06 Đinh Mùi`                                                        |
| [`vn-einvoice`](skills/vn-einvoice/SKILL.md)           | Schema hóa đơn điện tử, tính thuế/tổng, số tiền bằng chữ, provider mock; khung adapter MISA/Viettel/VNPT                      | `vn-skills einvoice example > invoice.json && vn-skills einvoice totals invoice.json`                     |
| [`vn-name`](skills/vn-name/SKILL.md)                   | Tách họ / tên đệm / tên, họ kép, sắp xếp theo tên hoặc danh sách bất kỳ (collation tiếng Việt), slug không dấu và chữ cái đầu | `vn-skills name split "Tôn Thất Tùng"`                                                                    |
| [`vn-number-format`](skills/vn-number-format/SKILL.md) | Định dạng/đọc số, tiền ₫, ngày dd/MM/yyyy kiểu Việt Nam; đọc "1tr2", "500k", "1,5 tỷ"                                         | `vn-skills numfmt parse "1tr2"` → `1200000`                                                               |

Xuất dạng schema.org `PostalAddress` (JSON-LD cho website): `vn-skills address convert --schema "12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM"`. stdout chỉ có JSON-LD; nếu phường cũ đã bị tách, danh sách phường ứng viên và cảnh báo được in ra stderr.

Chuyển hàng loạt địa chỉ đã lưu (mỗi dòng một địa chỉ → NDJSON, hoặc một cột trong file CSV; thoát với mã 2 nếu có dòng lỗi):

```bash
vn-skills address convert-file addresses.txt
vn-skills address convert-file customers.csv --csv --column address > converted.csv
vn-skills address convert-file customers.csv --csv --province-column province --district-column district --ward-column ward > converted.csv
vn-skills address convert-file addresses.txt --encoding windows-1258
```

BOM của UTF-8/UTF-16 được nhận diện tự động; dùng `--encoding <label>` (ví dụ `windows-1258`, `utf-16le`) cho file lưu từ Windows/Excel tiếng Việt. Các lệnh file của `einvoice` và `money speak -` cũng hỗ trợ.

Xuất danh mục dữ liệu đi kèm để nạp CSDL hoặc dropdown: `vn-skills address export <provinces|wards|mapping|legacy-provinces|legacy-districts|legacy-wards> [--format json|csv|sql] [--out <file>]`. CSV và SQL mở đầu bằng dòng chú thích nêu phiên bản dữ liệu, nghị quyết và `SOURCES.md`.

Kiểm tra hàng loạt mã số thuế, CCCD hoặc số điện thoại (mỗi dòng một giá trị → NDJSON, hoặc một cột CSV kèm cột `valid` và các cột kết quả; thoát với mã 2 nếu có dòng không hợp lệ; hỗ trợ `--encoding <label>` như trên):

```bash
vn-skills taxid validate-file suppliers.csv --csv --column mst > checked.csv
vn-skills id parse-file ids.txt
vn-skills phone parse-file phones.txt
```

## Cài skill

**Plugin Claude Code** (tất cả skill + MCP server, một lệnh):

```text
/plugin marketplace add beiryu/vn-skills
/plugin install vn-skills@vn-skills
```

**Claude Code:**

```bash
git clone https://github.com/beiryu/vn-skills
cp -r vn-skills/skills/vietqr ~/.claude/skills/        # hoặc .claude/skills/ trong project
```

Rồi hỏi: _"tạo QR chuyển 500k vào VCB số tài khoản 0011001234567"_ → Claude chạy skill và trả về `qr.png`.

Hoặc dùng CLI (skill đã được đóng gói sẵn):

```bash
npx -y @vn-skills/cli install vietqr --agent claude        # .claude/skills/vietqr (project)
npx -y @vn-skills/cli install all --agent cursor --global  # ~/.cursor/skills/*
```

`--agent` là `claude`, `cursor`, `codex`, `agents` hoặc `copilot` (`.github/skills/`, hoặc `~/.copilot/skills/` với `--global`). Không ghi đè thư mục có sẵn nếu thiếu `--force`; `--dry-run` chỉ in các bước.

**Cursor / Codex / agent khác:** copy đúng thư mục đó vào nơi agent tìm `SKILL.md` (`.cursor/skills/`, `.codex/skills/`…).
Skill chỉ cần Node.js 22+ vì gọi `npx -y @vn-skills/cli`. `.agents/skills/` được Codex ([docs](https://learn.chatgpt.com/docs/build-skills)), Cursor ([docs](https://cursor.com/docs/skills)), Gemini CLI ([docs](https://geminicli.com/docs/cli/skills/)) và GitHub Copilot trong VS Code, Copilot CLI và cloud agent ([docs](https://docs.github.com/en/copilot/concepts/customizations/agent-skills)) đọc; cài vào đó bằng `--agent agents`. Với Copilot cloud agent, hãy cài ở phạm vi dự án (`--agent agents`, không dùng `--global`), vì cloud agent không nạp skill cá nhân.

**Khi làm việc trong repo này** chạy `node packages/cli/dist/index.js …` thay cho `npx -y @vn-skills/cli …` để có JSON sạch. `pnpm vn-skills …` vẫn chạy được nhưng thêm output của wrapper (dòng lệnh được echo và `[ELIFECYCLE]` khi lỗi).

### claude.ai và Claude API

```bash
npx -y @vn-skills/cli install all --zip skills-zip    # ghi skills-zip/<skill>.zip
```

Tải các file zip lên claude.ai tại Customize > Skills, hoặc qua endpoint Skills của Claude API. Trên claude.ai, mỗi người dùng tự tải bản của mình. Chỉ `vietqr`, `vn-money-words` và `vn-tax-id` kèm script Python chạy được ở đó mà không cần npx hay mạng; các skill còn lại cần Node.js và mạng (`npx`), nên có thể không chạy trên Claude API. Zip có sẵn không bị ghi đè nếu thiếu `--force`; `--dry-run` không ghi gì.

## MCP server

```bash
claude mcp add vn-skills -- npx -y @vn-skills/mcp
```

Server gửi hướng dẫn sử dụng cho client khi kết nối (trong kết quả `initialize`), nên cài chỉ MCP mà không có thư mục `skills/` vẫn có các quy tắc chính.

Hoặc trong cấu hình MCP bất kỳ:

```json
{ "mcpServers": { "vn-skills": { "command": "npx", "args": ["-y", "@vn-skills/mcp"] } } }
```

Server cung cấp 42 tool, nhóm theo skill. Mọi tool đều được khai báo chỉ đọc và offline (`readOnlyHint: true`, `openWorldHint: false`).

| Skill              | Tool                                                                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vietqr`           | `vietqr_build`, `vietqr_parse`, `vietqr_decode`, `vietqr_banks`                                                                                                      |
| `vn-address`       | `vn_address_parse`, `vn_address_convert`, `vn_address_convert_batch`, `vn_address_search_wards`, `vn_address_history`, `vn_address_provinces`, `vn_address_province` |
| `vn-tax-id`        | `vn_tax_id_validate`, `vn_tax_id_validate_batch`, `vn_tax_id_check_digit`                                                                                            |
| `vn-id`            | `vn_id_parse`, `vn_id_parse_batch`                                                                                                                                   |
| `vn-phone`         | `vn_phone`, `vn_phone_parse_batch`                                                                                                                                   |
| `vn-holidays`      | `vn_holidays_year`, `vn_holidays_ics`, `vn_holidays_is_working_day`, `vn_holidays_add_working_days`, `vn_holidays_count_working_days`                                |
| `vn-money-words`   | `vn_money_to_words`, `vn_money_parse`, `vn_text_speech_normalize`                                                                                                    |
| `vn-lunar`         | `vn_lunar_from_solar`, `vn_lunar_to_solar`, `vn_lunar_month`, `vn_lunar_ics`, `vn_lunar_parse_date`, `vn_lunar_holidays`, `vn_lunar_tet`, `vn_lunar_canchi`          |
| `vn-einvoice`      | `vn_einvoice_validate`, `vn_einvoice_totals`, `vn_einvoice_vat`, `vn_einvoice_mock_issue`, `vn_einvoice_example`                                                     |
| `vn-name`          | `vn_name`                                                                                                                                                            |
| `vn-number-format` | `vn_number_format`                                                                                                                                                   |
| `data`             | `vn_data_info`                                                                                                                                                       |

Dòng `data` không thuộc skill nào: tool này trả về phiên bản dữ liệu đi kèm và luôn khả dụng dù `--toolsets` đặt thế nào.

Để tiết kiệm token ngữ cảnh, chỉ nạp một số nhóm: `--toolsets <nhóm>` (tên skill ở trên, hoặc `all`, mặc định) và `--tools <tên>` (thêm từng tool lẻ). Prompt và resource của nhóm không có tool nào được bật sẽ bị ẩn. Biến môi trường thay thế: `VN_SKILLS_TOOLSETS` và `VN_SKILLS_TOOLS` (cờ lệnh ưu tiên hơn). Tên không hợp lệ làm server dừng ngay khi khởi động. Dùng được với stdio, `--http` và `--rest` (`/openapi.json` chỉ liệt kê tool đã bật).

```bash
npx -y @vn-skills/mcp --toolsets vietqr,vn-address
npx -y @vn-skills/mcp --toolsets vn-lunar --tools vietqr_parse
```

Thẻ QR để in (ngân hàng, số tài khoản, số tiền bằng chữ) dạng SVG: `vn-skills vietqr build --bank VCB --account 0011001234567 --amount 500000 --template card -o card.svg`

Chèn logo cửa hàng vào giữa mã QR (PNG, cần `-o`): `vn-skills vietqr build --bank VCB --account 0011001234567 --amount 500000 --logo logo.png -o qr.png`

Client hỗ trợ MCP Apps (Claude, ChatGPT, VS Code, …) hiển thị kết quả VietQR (tạo với `image: true`) dưới dạng thẻ VietQR gồm ngân hàng, số tài khoản, số tiền và nút sao chép; client khác vẫn thấy JSON và ảnh như cũ.

Khi client khai báo capability `elicitation` của MCP, công cụ đổi địa chỉ sẽ hỏi người dùng chọn phường/xã mới nếu phường/xã cũ bị chia tách, và trả về `chosenBy` (`user` hoặc `default`).

**Ngân hàng tùy chỉnh:** truyền `--banks <file.json>` (mảng JSON các mục `Bank`) cho `vn-skills-mcp` (stdio hoặc `--http`) hoặc `vn-skills vietqr build|parse|decode|banks` để thêm/ghi đè ngân hàng khi chạy; trong core dùng `registerBanks()` / `resetBanks()` / `listBanks()`. vn-skills không kiểm chứng các mục do người dùng cung cấp.

### Prompts

Server cũng cung cấp prompt mẫu, hiển thị dạng lệnh `/` trong các client hỗ trợ MCP prompts: `tao-vietqr`, `doi-dia-chi-moi`, `kiem-tra-mst`, `doc-cccd`, `so-tien-bang-chu`, `ngay-lam-viec`, `doi-am-duong`, `kiem-tra-hoa-don`.

### Resources

Dữ liệu chỉ đọc mà client có thể đính kèm không cần gọi tool (đều là `application/json`):

### Cài đặt MCP theo client

Cần Node.js 22+. Mỗi client dùng file và cấu trúc riêng; xem tài liệu được liên kết để biết đúng vị trí file.

**[Claude Code](https://docs.claude.com/en/docs/claude-code/mcp):**

```bash
claude mcp add vn-skills -- npx -y @vn-skills/mcp
```

**[Claude Desktop](https://modelcontextprotocol.io/quickstart/user)** — `claude_desktop_config.json`:

```json
{ "mcpServers": { "vn-skills": { "command": "npx", "args": ["-y", "@vn-skills/mcp"] } } }
```

**[Cursor](https://docs.cursor.com/context/model-context-protocol)** — `.cursor/mcp.json` (dự án) hoặc `~/.cursor/mcp.json` (toàn cục), cùng cấu trúc `mcpServers`:

```json
{ "mcpServers": { "vn-skills": { "command": "npx", "args": ["-y", "@vn-skills/mcp"] } } }
```

**[VS Code](https://code.visualstudio.com/docs/copilot/customization/mcp-servers)** — `.vscode/mcp.json` (khóa gốc là `servers`, không phải `mcpServers`):

```json
{
  "servers": {
    "vn-skills": { "type": "stdio", "command": "npx", "args": ["-y", "@vn-skills/mcp"] }
  }
}
```

**[Codex](https://developers.openai.com/codex/mcp)** — `~/.codex/config.toml`:

```toml
[mcp_servers.vn-skills]
command = "npx"
args = ["-y", "@vn-skills/mcp"]
```

#### Docker

Build image từ repo này (server chạy offline, không cần biến môi trường):

```bash
docker build -t vn-skills-mcp .
```

Sau đó trỏ client tới image (chạy `docker run -i --rm vn-skills-mcp`):

```json
{
  "mcpServers": {
    "vn-skills": { "command": "docker", "args": ["run", "-i", "--rm", "vn-skills-mcp"] }
  }
}
```

Với Docker, truyền biến môi trường: `docker run -i --rm -e VN_SKILLS_TOOLSETS=vietqr,vn-address vn-skills-mcp`.

Client khác: dùng khối `mcpServers` chung ở trên. Agent AI (ví dụ Cline) có thể làm theo [llms-install.md](llms-install.md).

### Chế độ HTTP

Để dùng chung hoặc từ xa, chạy transport Streamable HTTP (tùy chọn, không lưu session, `POST /mcp`):

```bash
npx -y @vn-skills/mcp --http --port 3000   # http://127.0.0.1:3000/mcp
```

Mặc định chỉ lắng nghe trên `127.0.0.1`; dùng `--host 0.0.0.0` để mở ra ngoài (ví dụ `docker run -p 3000:3000 vn-skills-mcp --http --host 0.0.0.0`). Request có header `Origin` không phải localhost sẽ bị từ chối (403) trừ khi thêm `--allow-origin <origin>` (có thể lặp lại). Không có `--http` thì server dùng stdio.

**REST / GPT Actions:** thêm `--rest` (bị bỏ qua nếu không có `--http`) để phục vụ thêm `GET /openapi.json` (tài liệu OpenAPI 3.1.0 sinh từ danh sách tool) và `POST /tools/{name}` (nhận JSON, trả JSON kết quả của tool; trả `400` kèm `{ "ok": false, ... }` khi tool báo lỗi, JSON sai hoặc đầu vào sai, `404` nếu không có tool; lỗi có dạng `{ "ok": false, "error": { "code", "message" } }`). `vietqr_decode` nhận `path` (tệp trên máy chủ) hoặc `data` (PNG dạng base64 hoặc URL `data:image/png;base64,`, tối đa 5 MB sau khi giải mã và 20 megapixel) để client từ xa gửi trực tiếp ảnh. Nội dung ảnh không được trả về. Dùng `--public-url https://your.host` để `servers[0].url` trỏ tới URL HTTPS công khai. Với custom connector của Power Automate / Power Apps, `GET /swagger.json` phục vụ tài liệu Swagger 2.0; cần URL HTTPS công khai (ví dụ qua `--public-url`). Để dùng làm GPT Action: trong trình soạn GPT chọn Actions → Import from URL và nhập `https://your.host/openapi.json`.

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/beiryu/vn-skills/tree/main/examples/cloudflare-worker)

Hoặc triển khai lên một URL HTTPS công khai; thêm `https://<name>.workers.dev/mcp` nhận được vào bất kỳ client nào hỗ trợ Streamable HTTP.

## Thư viện

```ts
import {
  buildVietQR,
  convertAddress,
  validateTaxId,
  moneyToWords,
  lunarInfo,
  maskVndInput,
} from '@vn-skills/core';

maskVndInput('1234', 4); // { text: "1.234", caret: 5, value: 1234, digits: "1234" } — định dạng số tiền khi gõ
```

Mọi hàm trả về `{ ok: true, ... }` hoặc `{ ok: false, error: { code, message, hint } }`, không ném exception với input sai.

### Validator Standard Schema

`@vn-skills/core/schema` xuất `vnPhone()`, `vnTaxId()` và `vnCitizenId()` theo chuẩn [Standard Schema](https://standardschema.dev/) v1, nên các thư viện hỗ trợ Standard Schema (như resolver của react-hook-form) dùng được mà không cần adapter.

```ts
import { vnPhone, vnTaxId, vnCitizenId } from '@vn-skills/core/schema';

vnPhone()['~standard'].validate('0912345678'); // { value: { e164: '+84912345678', ... } }
vnTaxId()['~standard'].validate('0100233480'); // { issues: [{ message, code: 'INVALID_CHECKSUM' }] }

// ví dụ với react-hook-form
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema';

const resolver = standardSchemaResolver(vnCitizenId());
```

## Google Sheets

`packages/sheets` (private, không đăng lên npm) build các hàm tuỳ chỉnh Apps Script từ `@vn-skills/core`:
`pnpm --filter ./packages/sheets build` tạo `packages/sheets/dist/vn-skills.gs`, `vn-skills-lite.gs` và `appsscript.json`.

1. Trong Google Sheet mở **Tiện ích mở rộng → Apps Script**, dán nội dung một file `.gs`.
2. Đặt múi giờ `Asia/Ho_Chi_Minh` (Cài đặt dự án, hoặc dùng `timeZone` trong `appsscript.json`).
3. Lưu và dùng hàm trong ô. Mỗi hàm nhận một giá trị hoặc một vùng và trả về cùng kích thước; ô lỗi trả về nội dung lỗi.

| Hàm                               | Ví dụ                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| `VN_TIEN_CHU(amount, [thousand])` | `=VN_TIEN_CHU(A2)`, `=VN_TIEN_CHU(A2:A9, "ngàn")`                                              |
| `VN_SO_THANH_CHU(number)`         | `=VN_SO_THANH_CHU(A2)`                                                                         |
| `VN_MST(taxId)`                   | `=VN_MST(A2:A9)` → TRUE/FALSE                                                                  |
| `VN_AM_LICH(date)`                | `=VN_AM_LICH(A2)` hoặc `=VN_AM_LICH("29/01/2025")`                                             |
| `VN_NGAY_LAM_VIEC(date)`          | `=VN_NGAY_LAM_VIEC(A2)` → TRUE/FALSE                                                           |
| `VN_CONG_NGAY_LAM_VIEC(date, n)`  | `=VN_CONG_NGAY_LAM_VIEC(A2, 5)` (chuỗi yyyy-mm-dd)                                             |
| `VN_DIA_CHI_MOI(address)`         | `=VN_DIA_CHI_MOI(A2)` (chỉ bản đầy đủ)                                                         |
| `VN_SDT(phone, [format])`         | `=VN_SDT(A2)`, `=VN_SDT(A2, "e164")`, `"carrier"`                                              |
| `VN_TACH_TEN(name, part)`         | `=VN_TACH_TEN(A2, "ten")` (`ho`, `dem`, `ten`)                                                 |
| `VN_CCCD(id, [field])`            | `=VN_CCCD(A2, "tinh")` (`hop_le`, `tinh`, `tinh_moi`, `gioi_tinh`, `nam_sinh`; chỉ bản đầy đủ) |

Kích thước (theo build): `vn-skills.gs` ≈ 2533 KiB (gồm dữ liệu địa chỉ và `VN_CCCD`), `vn-skills-lite.gs` ≈ 49 KiB (không có dữ liệu và hàm địa chỉ). Nếu bản đầy đủ quá lớn với dự án của bạn, hãy dùng bản lite.

## Excel

`packages/excel` (private, không đăng lên npm) build add-in hàm tuỳ chỉnh Excel từ cùng các wrapper với Google Sheets:
`pnpm --filter ./packages/excel build` tạo `packages/excel/dist/functions.js`, `functions.json`, `functions.html` và `manifest.xml`.

1. Host thư mục `dist/` qua HTTPS (manifest trỏ tới `https://localhost:3000`; đặt `VN_EXCEL_BASE_URL` trước khi build để dùng địa chỉ khác).
2. Sideload `dist/manifest.xml` theo [tài liệu sideload của Microsoft](https://learn.microsoft.com/en-us/office/dev/add-ins/testing/test-debug-office-add-ins#sideload-an-office-add-in-for-testing).
3. Dùng hàm trong ô. Mỗi hàm nhận một giá trị hoặc một vùng và trả về cùng kích thước; ô lỗi trả về nội dung lỗi. Ngày có thể là ô ngày (số serial) hoặc chuỗi `dd/mm/yyyy`.

| Hàm                               | Ví dụ                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------ |
| `VN.TIEN_CHU(amount, [thousand])` | `=VN.TIEN_CHU(A2)`, `=VN.TIEN_CHU(A2:A9, "ngàn")`                              |
| `VN.SO_THANH_CHU(number)`         | `=VN.SO_THANH_CHU(A2)`                                                         |
| `VN.MST(taxId)`                   | `=VN.MST(A2:A9)` → TRUE/FALSE                                                  |
| `VN.AM_LICH(date)`                | `=VN.AM_LICH(A2)` hoặc `=VN.AM_LICH("29/01/2025")`                             |
| `VN.NGAY_LAM_VIEC(date)`          | `=VN.NGAY_LAM_VIEC(A2)` → TRUE/FALSE                                           |
| `VN.CONG_NGAY_LAM_VIEC(date, n)`  | `=VN.CONG_NGAY_LAM_VIEC(A2, 5)` (chuỗi yyyy-mm-dd)                             |
| `VN.DIA_CHI_MOI(address)`         | `=VN.DIA_CHI_MOI(A2)`                                                          |
| `VN.SDT(phone, [format])`         | `=VN.SDT(A2)`, `=VN.SDT(A2, "e164")`, `"carrier"`                              |
| `VN.TACH_TEN(name, part)`         | `=VN.TACH_TEN(A2, "ten")` (`ho`, `dem`, `ten`)                                 |
| `VN.CCCD(id, [field])`            | `=VN.CCCD(A2, "tinh")` (`hop_le`, `tinh`, `tinh_moi`, `gioi_tinh`, `nam_sinh`) |

Kích thước (theo build): `functions.js` ≈ 2531 KiB, gồm dữ liệu địa chỉ nên có `VN.DIA_CHI_MOI`.

## Phát triển

```bash
pnpm install && pnpm build && pnpm test
pnpm build-data      # tải lại dữ liệu từ commit upstream đã ghim (cần mạng)
```

Nguồn dữ liệu, license và ngày cập nhật: [packages/core/data/SOURCES.md](packages/core/data/SOURCES.md). Xem thêm [CONTRIBUTING.md](CONTRIBUTING.md).

## Lộ trình

Sắp tới: bản Python và
adapter hóa đơn gọi sandbox thật. Danh sách đầy đủ kèm tiêu chí hoàn thành: [ROADMAP.md](ROADMAP.md).

## Cộng đồng

[Đóng góp](CONTRIBUTING.md) · [Quản trị dự án](GOVERNANCE.md) · [Quy tắc ứng xử](CODE_OF_CONDUCT.md) ·
[Bảo mật](SECURITY.md) · [Chính sách tên & thương hiệu](TRADEMARK.md) · [Tài trợ](https://github.com/sponsors/beiryu)

## Lưu ý

Dự án chỉ cung cấp công cụ kỹ thuật, **không thay thế tư vấn thuế / pháp lý / kế toán**, không truy vấn hay scrape hệ thống
của cơ quan nhà nước, và không bảo đảm một MST đã được đăng ký hay một địa chỉ được đơn vị vận chuyển chấp nhận.

VietQR và NAPAS là nhãn hiệu của Công ty Cổ phần Thanh toán Quốc gia Việt Nam (NAPAS); tên ngân hàng thuộc về chủ sở
hữu tương ứng. vn-skills không liên kết, không được bảo trợ hay chứng nhận bởi NAPAS, ngân hàng hay cơ quan nhà nước nào.

## License

MIT. Dữ liệu đóng gói lấy từ các bộ dữ liệu cộng đồng license MIT (xem
[SOURCES.md](packages/core/data/SOURCES.md) và toàn văn license tại
[THIRD_PARTY_NOTICES.md](packages/core/THIRD_PARTY_NOTICES.md)); lịch âm được cài đặt độc lập từ các công thức trong sách _Astronomical Algorithms_ của Jean Meeus.
