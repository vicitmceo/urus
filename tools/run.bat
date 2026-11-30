@echo off
cd /d "%~dp0"
python -W ignore mapper_client.py >nul 2>&1
