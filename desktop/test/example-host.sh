#!/bin/sh
set -eu
test "$#" -eq 1
test "$1" = "--lighten-password"
IFS= read -r input
test "$input" = ' 演示 $!* '
if IFS= read -r extra; then exit 1; fi
echo 'LIGHTEN012 {"ok":true}'
