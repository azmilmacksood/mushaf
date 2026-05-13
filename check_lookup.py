import json, urllib.request

url = "https://api.quran.com/api/v4/verses/by_page/569?words=true&word_fields=code_v2,line_number,position,char_type_name,page_number&per_page=50"
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
data = json.loads(urllib.request.urlopen(req).read())

ayahinfo = json.load(open('src/data/ayahinfo-lines.json'))
entries = ayahinfo['569']

# Build lookup
lookup = {}
for s, a, p, l in entries:
    lookup[f'{s}:{a}:{p}'] = l

# Show resulting line distribution after override
lines = {}
for v in data['verses']:
    for w in v['words']:
        if w.get('page_number', 569) == 569:
            sura, ayah = v['verse_key'].split(':')
            key = f'{sura}:{ayah}:{w["position"]}'
            line = lookup.get(key, w['line_number'])
            lines.setdefault(line, []).append(f'{v["verse_key"]}:{w["position"]}')

print('After ayahinfo override - words per line:')
for l in sorted(lines):
    print(f'  line {l}: {len(lines[l])} words')
print(f'\nTotal lines used: {len(lines)}')
