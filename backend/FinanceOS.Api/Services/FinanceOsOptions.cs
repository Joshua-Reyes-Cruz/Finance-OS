namespace FinanceOS.Api.Services;

public sealed class FinanceOsOptions
{
    public bool SeedDemoData { get; set; }
    public string TimeZone { get; set; } = "America/Los_Angeles";
    public int[] SyncHours { get; set; } = [6, 18];
    public bool RunSyncOnStartup { get; set; } = true;
    public decimal CheckingFloor { get; set; } = 2000;
    public decimal EmergencyFundTarget { get; set; } = 10000;
    public decimal MonthlyInvestmentContribution { get; set; } = 1750;
    public string PrimaryGoal { get; set; } = "Property fund";
    public decimal PrimaryGoalTarget { get; set; } = 120000;
    public string PrimaryGoalDate { get; set; } = "Jun 2030";
}
