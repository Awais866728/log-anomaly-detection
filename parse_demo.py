from itertools import islice
from src.parsing.drain_parser import DrainParser, extract_content
parser = DrainParser("HDFS")
with open("data/raw/HDFS/HDFS.log", encoding="utf-8", errors="replace") as f:
    for line in islice(f, 8):
        event, template = parser.parse(extract_content(line, "HDFS"))
        print(line.strip()[:110])
        print(f"   -> event {event}: {template}\n")
print("8 lines ->", parser.num_templates, "event types")
