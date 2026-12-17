Private Sub Workbook_Open()
    Game.Boot
End Sub

Private Sub Workbook_Activate()
    Game.KeysOn
End Sub

Private Sub Workbook_Deactivate()
    Game.KeysOff
End Sub

Private Sub Workbook_BeforeClose(Cancel As Boolean)
    Game.Shutdown
End Sub
