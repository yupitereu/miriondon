#!/bin/bash
set -euo pipefail
umask 077
recovery_dir="${MIRIONDON_RECOVERY_DIRECTORY:-${HOME}/.local/share/miriondon-recovery/dev}"
mkdir -p "$recovery_dir"
chmod 700 "$recovery_dir"
private_path="$recovery_dir/private-key.encrypted.pem"
public_path="$recovery_dir/public-key.der"
if [[ -e "$private_path" || -e "$public_path" ]]; then
  printf '복구 키 파일이 이미 있습니다. 기존 파일을 덮어쓰지 않습니다.\n' >&2
  exit 1
fi
private_tmp=$(mktemp "$recovery_dir/.private.XXXXXX")
public_tmp=$(mktemp "$recovery_dir/.public.XXXXXX")
trap 'rm -f "$private_tmp" "$public_tmp"' EXIT
printf '\n복구 개인키를 보호할 암호를 두 번 입력하세요. 암호는 화면에 표시되지 않습니다.\n'
openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:3072 | openssl pkcs8 -topk8 -v2 aes-256-cbc -v2prf hmacWithSHA256 -iter 600000 -out "$private_tmp"
printf '\n공개키를 만들기 위해 방금 정한 암호를 한 번 더 입력하세요.\n'
openssl pkey -in "$private_tmp" -pubout -outform DER -out "$public_tmp"
ln "$private_tmp" "$private_path"
ln "$public_tmp" "$public_path"
printf '\n암호화된 개인키: %s\n공개키: %s\n' "$private_path" "$public_path"
printf '개인키 파일을 별도의 안전한 위치에도 보관하고 암호는 파일과 분리해 보관하세요.\n'
