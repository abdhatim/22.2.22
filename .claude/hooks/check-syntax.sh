#!/bin/sh
# After Claude edits a .js or .mjs file, check it still parses; a syntax error goes straight back to Claude.
file=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).tool_input.file_path||"")}catch{}})')
case "$file" in
  */node_modules/*) exit 0 ;;
  *.js|*.mjs) node --check "$file" >&2 || exit 2 ;;
esac
exit 0
