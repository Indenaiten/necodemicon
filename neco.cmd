@echo off
rem Lanza Necodemicon sin instalarlo globalmente. Uso: neco.cmd [carpeta]
node "%~dp0dist\cli.js" %*
