"""把輸入的文字整理成 Markdown 待辦清單。"""

def checklist(lines: list[str]) -> str:
    return "\n".join(f"- [ ] {line.strip()}" for line in lines if line.strip())


if __name__ == "__main__":
    print(checklist(["確認需求", "撰寫測試", "整理程式碼"]))
