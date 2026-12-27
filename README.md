# QuotaSlate — a private usage report for Codex

Turn selected Codex CLI rollout logs into a **support-ready note**, without sharing your prompts, repository paths, account IDs or source code.

[**Try the sample in your browser**](https://quotaslate.neonhyssop256.chatgpt.site/tool#en) · [Download the offline HTML](https://github.com/ll12136/quotaslate/releases/latest/download/QuotaSlate.html) · [Field guide & support template](https://quotaslate.neonhyssop256.chatgpt.site/field-guide#en) · [中文说明](#中文使用)

![Synthetic example showing the five-minute activity spike and an English support note](preview.png)

You notice a quota jump. Was it a long request, repeated work, a cache change, or activity on another device? QuotaSlate shows what your **local records** can establish and leaves the rest as questions for support. It is not a billing calculator or a tool for obtaining refunds.

**A 30-second check:** open the example, choose **Find peak 5 min**, then enable **Hide exact dates and times**. The note should show **207,545** tokens and no timestamps. Nothing is submitted. For real logs, download the HTML and open it offline if you prefer not to trust a hosted page.

## Codex CLI

1. Download **QuotaSlate.html** from [Releases](https://github.com/ll12136/quotaslate/releases), then open the local file in a current desktop browser. No installer, extension, token, API key, account or runtime is required. The bundled example should show **508,375** tokens with a **207,545** five-minute peak. All example activity is synthetic.
2. In the file picker, open `~/.codex/sessions/YYYY/MM/DD/` (Windows: `%USERPROFILE%\.codex\sessions\YYYY\MM\DD\`). With a custom `CODEX_HOME`, use its `sessions` directory. Choose one or more **rollout-*.jsonl** files from one account. Each selection replaces the previous batch. Do not select `auth.json`.
3. Click **Find peak 5 min** or select a custom interval, then review the note. Use **Hide exact dates and times** if that detail is sensitive. Export TXT or JSON, or print with browser headers and footers turned off. The JSON adds numeric quality flags. Never post your original session logs in an issue.
4. Use **Clear** or close the page when finished. Any exported files and clipboard content remain under your control.

The report includes cached vs. uncached input, output, a rolling peak, same-window limit snapshots when available, and repeated-tool indicators. It can be written in English or Simplified Chinese. The interface language can also be switched independently.

## Privacy and verification

The downloadable tool is a single inspectable HTML file with an embedded Web Worker, no third-party scripts, no persistent browser storage, and a Content Security Policy that blocks network connections. External documentation and product links open only after a click. The *download website* and GitHub can process normal web requests; offline analysis does not require either. You can disconnect before opening the file.

Check the SHA-256 against **SHA256SUMS.txt** on the release. For an optional synthetic verification, download the repository and run `node verify.mjs` (Node.js 22+). It runs the actual embedded parser, including overlapping files, duplicate responses, legacy counters, fork metadata, counter resets, oversized lines and export-boundary checks. No private logs or npm packages are needed.

## Accounting rules

- Prefer `token_usage_record.payload.usage` and deduplicate by response ID across the whole batch. Do not sum cumulative mirrors on the same thread. Cached input is a subset of input; reasoning is not added on top of output.
- On legacy-only threads use increments of `event_msg.token_count.info.total_token_usage`. Skip flat snapshots, use the last observed usage when a counter restarts, and flag uncertain starts. The first session header identifies the thread. Shared or incomplete logs may still undercount or overcount. A thread which changes format may miss the older portion.
- The rolling maximum sums events in **(end − 5 minutes, end]**, not fixed clock buckets. Quota percentages are compared only for matching limit type, length and reset time. A balance change is not attributed to a particular response.
- Repeated arguments from the third consecutive identical tool call, or a sharp drop in input-cache share, are investigation hints, **not proof of waste**. Large lines over about 2 million characters are skipped.
- Server usage, plan rules, background jobs and other devices may be missing. This report cannot establish a charge, overbilling or entitlement to a refund.

## Access and scope

The analyzer, full export and verification harness are free to use. No payment or sign-up is required. If you need to compare multiple reports, [try the synthetic Casebook example](https://quotaslate.neonhyssop256.chatgpt.site/casebook-sample#en). Select the third row to see why overlapping time ranges cannot safely be added. The separate offline personal edition imports your own JSON reports. [Request details of the proposed US$5 one-time offer](https://quotaslate.neonhyssop256.chatgpt.site/?ref=github#casebook). This is an inquiry, not a checkout or subscription.

This repository is source-visible, not an open-source license grant. You may download and run the analyzer free of charge for your own personal or internal work. No rights to resell, relicense, or redistribute the software are granted here.

For bugs, use a **synthetic** reproduction with invented fields only. Please do not include real logs, screenshots of account pages, credentials, emails or full paths. This independent project is not affiliated with OpenAI. Developed with AI assistance.

## 中文使用

[在线体验模拟数据](https://quotaslate.neonhyssop256.chatgpt.site/tool#zh) · [额度核对指南与客服模板](https://quotaslate.neonhyssop256.chatgpt.site/field-guide#zh) · [多份报告对比示例](https://quotaslate.neonhyssop256.chatgpt.site/casebook-sample#zh)

![QuotaSlate 中文界面；用量、时间和余额全部是模拟数据](preview-zh.png)

下载 [QuotaSlate.html](https://github.com/ll12136/quotaslate/releases/latest/download/QuotaSlate.html)，直接双击，点右上角“中文”。先看到模拟示例，再点“选择日志”，进入 `%USERPROFILE%\.codex\sessions` 下对应的年月日目录，选择同一账号的一个或多个 `rollout-*.jsonl`。点“定位最高 5 分钟”，核对报告后导出。可以勾选“导出时隐藏具体日期和时间”。

免费版本不要求注册、登录或联网分析。只凭本地日志不能认定平台多扣，也不能推算退款金额。不要上传真实对话或账号文件。可选的 Casebook 个人版支持离线比较和归档多份报告，[可在官网索取 5 美元买断版的信息](https://quotaslate.neonhyssop256.chatgpt.site/?lang=zh&ref=github#casebook)。目前是询价，不会扣款。
